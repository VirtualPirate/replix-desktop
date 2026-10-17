// The job manager. A make job runs Claude Code (the skill writes index.html) and renders it;
// a render job renders the latest index.html with new options. Both write v<N>/progress.jsonl,
// whose step lines become the run card's steps.
import { randomUUID } from "node:crypto";
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { JobKind, Options } from "@shared/types";
import { agentLabel, agentOf } from "@shared/options";
import type { JobEvent, JobInfo, JobInputs, MakeInput, RenderInput, RenderResult } from "@shared/ipc";
import { projectDir, resourcesDir, skillDir, versionDir } from "../paths";
import { renderCommand, renderInChild, validateInChild, shellQuote as q } from "../render";
import { JobError, installSkill, isAbort, runAgent } from "./run";
import { publish, readRegular, validationBridge } from "./validation";

type Emit = (e: JobEvent) => void;
type DOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Body = DOmit<JobEvent, keyof JobInfo>;
type Ctx = { send: (e: Body) => void; signal: AbortSignal };

/** `stopped`: aborted by the user's Stop (cancelJob), not by a deletion or quitting. */
const jobs = new Map<string, { info: JobInfo; ctrl: AbortController; stopped: boolean }>();
const TIME_LIMIT_MIN: Record<JobKind, number> = { make: 60, render: 30 };

export function startJob<K extends JobKind>(kind: K, input: JobInputs[K], emit: Emit): { jobId: string } {
  const jobId = randomUUID();
  const info: JobInfo = { jobId, kind, projectId: input.projectId, demoId: input.demoId, runId: input.runId, version: input.version };
  const ctrl = new AbortController();
  const job = { info, ctrl, stopped: false };
  jobs.set(jobId, job);
  // A hung CLI or render must not keep a run card spinning forever.
  let timedOut = false;
  const limit = TIME_LIMIT_MIN[kind];
  const timer = setTimeout(() => ((timedOut = true), ctrl.abort()), limit * 60_000);
  let closed = false;
  const send = (e: Body) => {
    if (closed) return;
    if (e.type !== "steps") closed = true;
    emit({ ...info, ...e } as JobEvent);
  };
  const run = (kind === "make" ? make : render) as (i: JobInputs[K], c: Ctx) => Promise<RenderResult>;
  // setImmediate: the caller gets its jobId before the first event.
  setImmediate(() =>
    run(input, { send, signal: ctrl.signal })
      .then((result) => send({ type: "done", result }))
      .catch((err) => {
        if (timedOut) return send({ type: "error", message: `This took longer than ${limit} minutes, so Replix stopped it. Try again.` });
        if (job.stopped) return send({ type: "stopped" });
        if (isAbort(err) || ctrl.signal.aborted) return; // the app is quitting, or the demo was deleted
        if (!(err instanceof JobError)) console.error(`[jobs] ${kind} failed`, err);
        send({ type: "error", message: err instanceof JobError ? err.message : `Something went wrong: ${(err as Error)?.message ?? err}` });
      })
      .finally(() => {
        clearTimeout(timer);
        jobs.delete(jobId);
      }),
  );
  return { jobId };
}

export function listJobs(): JobInfo[] {
  return [...jobs.values()].map((j) => j.info);
}
/** Stop (the run card's button): the job of run card `runId` ends with a `stopped` event once its processes are gone. */
export function cancelJob(runId: string): void {
  for (const j of jobs.values())
    if (j.info.runId === runId) {
      j.stopped = true;
      j.ctrl.abort();
    }
}

/** Stops the jobs of deleted demos and projects (their folders are about to go). */
export function cancelJobsOf(demoIds: string[], projectIds: string[]): void {
  for (const j of jobs.values()) if (demoIds.includes(j.info.demoId) || projectIds.includes(j.info.projectId)) j.ctrl.abort();
}

/** Kill every running job (app quit). */
export function cancelAll(): void {
  for (const j of jobs.values()) j.ctrl.abort();
}

/* ---------------- helpers ---------------- */

/** v<N>/ recreated empty: a retry starts clean. */
function freshDir(i: { projectId: string; demoId: string; version: number }) {
  const dir = versionDir(i.projectId, i.demoId, i.version);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Follows a progress.jsonl as it grows (polled every 500 ms). */
function tail(file: string, onLine: (o: Record<string, unknown>) => void) {
  let offset = 0;
  let rest = "";
  const drain = () => {
    let fd: number;
    try {
      const size = statSync(file).size;
      if (size <= offset) return;
      fd = openSync(file, "r");
      const buf = Buffer.alloc(size - offset);
      readSync(fd, buf, 0, buf.length, offset);
      closeSync(fd);
      offset = size;
      rest += buf.toString("utf8");
    } catch {
      return;
    }
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) {
      if (!l.trim()) continue;
      try {
        onLine(JSON.parse(l));
      } catch {
        /* a broken line: skip it */
      }
    }
  };
  const timer = setInterval(drain, 500);
  return {
    stop() {
      drain();
      clearInterval(timer);
    },
  };
}

/** Runs `work` while `{"t":"step","label"}` lines in a fresh progress.jsonl become steps: the newest is current, the rest done. */
async function withSteps<T>(progress: string | string[], ctx: Ctx, work: () => Promise<T>): Promise<T> {
  const files = typeof progress === "string" ? [progress] : progress;
  for (const file of files) writeFileSync(file, "");
  const labels: string[] = [];
  const send = (finished: boolean) => ctx.send({ type: "steps", steps: labels.map((label, k) => ({ label, done: finished || k < labels.length - 1 })) });
  const tails = files.map((file) => tail(file, (o) => {
    if (o.t !== "step" || typeof o.label !== "string" || !o.label.trim()) return;
    labels.push(o.label.trim());
    send(false);
  }));
  try {
    const result = await work();
    for (const t of tails) t.stop();
    send(true);
    return result;
  } finally {
    for (const t of tails) t.stop();
  }
}

/** Renders v<N>/index.html into v<N>/video.mp4 (the render CLI appends its steps to `progress`). */
async function record(dir: string, options: Options, progress: string, signal: AbortSignal): Promise<RenderResult> {
  const html = join(dir, "index.html");
  try {
    const r = await renderInChild({ html, options, out: join(dir, "video.mp4"), progress, signal });
    return { html, video: r.video, thumb: r.thumb, frame: r.frame, duration: r.duration, caption: r.caption };
  } catch (e) {
    if (isAbort(e) || signal.aborted) throw e;
    const msg = String((e as Error)?.message ?? e);
    throw new JobError(/^Rendering failed/.test(msg) ? msg : `Rendering failed: ${msg}`);
  }
}

/* ---------------- make ---------------- */

async function make(i: MakeInput, ctx: Ctx): Promise<RenderResult> {
  try {
    if (!statSync(i.folder).isDirectory()) throw new Error();
  } catch {
    throw new JobError("The project folder can't be found. Check that it still exists, then try again.");
  }
  const agent = agentOf(i.model);
  const project = projectDir(i.projectId);
  // Read before freshDir: the starting point must survive even if it lives in v<N>/.
  const start = readFileSync(i.previous ?? join(skillDir(i.style), "assets", "skeleton.html"));
  const dir = freshDir(i);
  const cwd = agent === "codex" ? dir : project;
  const skill = installSkill(skillDir(i.style), cwd, agent);
  const html = join(dir, "index.html");
  writeFileSync(html, start);
  const progress = join(dir, "progress.jsonl");
  // The stills Claude checks are composed with the user's options (format, captions, zoom).
  const optionsFile = join(dir, "options.json");
  writeFileSync(optionsFile, JSON.stringify(i.options, null, 2));
  const cli = renderCommand();
  const progressCmd = `node ${q(join(skill, "scripts", "progress.mjs"))}`;
  const jobFile = join(dir, "job.json");
  // Where the skill answers a prompt the page can't do (another style, a render option) instead of writing out.
  const reply = join(dir, "reply.txt");
  const checks = agent === "codex" ? mkdtempSync(join(tmpdir(), "replix-checks-")) : null;
  const bridge = checks ? validationBridge(dir, checks, ctx.signal, async (request, signal) => {
    const stage = mkdtempSync(join(checks, "check-"));
    const snapshot = join(stage, "index.html");
    writeFileSync(snapshot, readRegular(html, 8 * 1024 * 1024));
    writeFileSync(join(stage, "options.json"), JSON.stringify(i.options));
    return validateInChild(request.operation, snapshot, stage, request.times ?? [], signal);
  }) : null;
  let checkCmd = "";
  if (bridge) {
    const helper = join(skill, "scripts", "validate.mjs");
    copyFileSync(join(resourcesDir(), "skill", "validate.mjs"), helper);
    checkCmd = `node ${q(helper)} ${q(join(dir, ".replix-check.json"))} ${q(bridge.responseFile)}`;
  }
  writeFileSync(
    jobFile,
    JSON.stringify(
      {
        style: i.style,
        prompt: i.prompt,
        history: i.history,
        ...(i.previous ? { previous: i.previous } : {}),
        out: html,
        reply,
        length: i.options.length,
        options: i.options,
        changed: i.changed,
        repo: i.folder,
        progress,
        tools: { progress: `${progressCmd} ${q(progress)}`, timeline: bridge ? `${checkCmd} timeline` : `${cli} timeline ${q(html)}`, frames: bridge ? `${checkCmd} frames` : `${cli} frames ${q(html)} ${q(join(dir, "stills"))} --options ${q(optionsFile)}` },
      },
      null,
      2,
    ),
  );
  const renderProgress = checks ? join(checks, "render-progress.jsonl") : progress;
  return withSteps(checks ? [progress, renderProgress] : progress, ctx, async () => {
    const prompt = agent === "codex" ? `Read and follow the skill at ${JSON.stringify(join(skill, "SKILL.md"))}. Run that skill for the job at ${JSON.stringify(jobFile)}. The source repository is read-only; only write this version. Do not ask questions.` : `/${basename(skill)} ${jobFile}`;
    await runAgent({ prompt, model: i.model, effort: i.effort, cwd, logFile: join(dir, `${agent}.log`), signal: ctx.signal, folder: i.folder, bash: [cli, progressCmd] });
    await bridge?.stop();
    const generated = checks ? readRegular(html, 8 * 1024 * 1024) : readFileSync(html);
    if (generated.equals(start)) {
      let said = "";
      try {
        said = (checks ? readRegular(reply, 8192).toString() : readFileSync(reply, "utf8")).trim().slice(0, 400);
      } catch { /* no reply: it just stopped */ }
      throw new JobError(said || `${agentLabel(agent)} stopped before it wrote index.html.`);
    }
    if (!checks) return record(dir, i.options, progress, ctx.signal);
    const stage = join(checks, "final");
    mkdirSync(stage);
    writeFileSync(join(stage, "index.html"), generated);
    const result = await record(stage, i.options, renderProgress, ctx.signal);
    for (const key of ["html", "video", "thumb", "frame"] as const) {
      const destination = join(dir, basename(result[key]));
      publish(result[key], destination);
      result[key] = destination;
    }
    return result;
  }).finally(async () => { await bridge?.stop(); if (checks) rmSync(checks, { recursive: true, force: true }); });
}

/* ---------------- render ---------------- */

async function render(i: RenderInput, ctx: Ctx): Promise<RenderResult> {
  const start = readFileSync(i.previous);
  const dir = freshDir(i);
  writeFileSync(join(dir, "index.html"), start);
  const progress = join(dir, "progress.jsonl");
  return withSteps(progress, ctx, () => record(dir, i.options, progress, ctx.signal));
}
