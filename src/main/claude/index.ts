// The job manager. A make job runs the model's agent, Claude Code or Codex (the skill writes index.html),
// and renders it; a render job renders the latest index.html with new options. Both write v<N>/progress.jsonl,
// whose step lines become the run card's steps.
import { randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Agent, JobKind, Options } from "@shared/types";
import type { JobEvent, JobInfo, JobInputs, MakeInput, RenderInput, RenderResult } from "@shared/ipc";
import { agentOf, modelAgent } from "@shared/options";
import { projectDir, skillDir, versionDir } from "../paths";
import { renderCommand, renderInChild, shellQuote as q } from "../render";
import { JobError, installSkill, isAbort, runClaude, type RunOptions } from "./run";
import { runCodex } from "./codex";

/** What differs per agent: where it finds project skills, how it runs and is prompted, its log, and whether its
 *  sandbox can start the render engine (Codex's can't: on macOS, Electron aborts under its Seatbelt profile; the
 *  skill then checks timing and layout by reading the page). */
const RUNNERS: Record<Agent, { root: string; run: (o: RunOptions) => Promise<void>; prompt: (skill: string, job: string) => string; log: string; renders: boolean }> = {
  claude: { root: ".claude", run: runClaude, prompt: (skill, job) => `/${basename(skill)} ${job}`, log: "claude.log", renders: true },
  // A linked mention picks this copy even when the user has a skill of the same name. A space in the path is fine
  // (Codex 0.163); `<path>` or a relative path isn't.
  codex: { root: ".agents", run: runCodex, prompt: (skill, job) => `[$${basename(skill)}](${join(skill, "SKILL.md")}) ${job}`, log: "codex.log", renders: false },
};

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
async function withSteps<T>(progress: string, ctx: Ctx, work: () => Promise<T>): Promise<T> {
  writeFileSync(progress, "");
  const labels: string[] = [];
  const send = (finished: boolean) => ctx.send({ type: "steps", steps: labels.map((label, k) => ({ label, done: finished || k < labels.length - 1 })) });
  const t = tail(progress, (o) => {
    if (o.t !== "step" || typeof o.label !== "string" || !o.label.trim()) return;
    labels.push(o.label.trim());
    send(false);
  });
  try {
    const result = await work();
    t.stop();
    send(true);
    return result;
  } finally {
    t.stop();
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
  const cwd = projectDir(i.projectId);
  const agent = modelAgent(i.model);
  const runner = RUNNERS[agent];
  const skill = installSkill(skillDir(i.style), cwd, runner.root);
  // Read before freshDir: the starting point must survive even if it lives in v<N>/.
  const start = readFileSync(i.previous ?? join(skill, "assets", "skeleton.html"));
  const dir = freshDir(i);
  const html = join(dir, "index.html");
  writeFileSync(html, start);
  const progress = join(dir, "progress.jsonl");
  // The stills the agent checks are composed with the user's options (format, captions, zoom).
  const optionsFile = join(dir, "options.json");
  writeFileSync(optionsFile, JSON.stringify(i.options, null, 2));
  const cli = renderCommand();
  const progressCmd = `node ${q(join(skill, "scripts", "progress.mjs"))}`;
  const jobFile = join(dir, "job.json");
  // Where the skill answers a prompt the page can't do (another style, a render option) instead of writing out.
  const reply = join(dir, "reply.txt");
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
        tools: {
          progress: `${progressCmd} ${q(progress)}`,
          ...(runner.renders ? { timeline: `${cli} timeline ${q(html)}`, frames: `${cli} frames ${q(html)} ${q(join(dir, "stills"))} --options ${q(optionsFile)}` } : {}),
        },
      },
      null,
      2,
    ),
  );
  return withSteps(progress, ctx, async () => {
    await runner.run({ model: i.model, effort: i.effort, cwd, signal: ctx.signal, folder: i.folder, bash: [cli, progressCmd], prompt: runner.prompt(skill, jobFile), logFile: join(dir, runner.log) });
    if (readFileSync(html).equals(start)) {
      let said = "";
      try {
        said = readFileSync(reply, "utf8").trim().slice(0, 400);
      } catch { /* no reply: it just stopped */ }
      throw new JobError(said || `${agentOf(agent).name} stopped before it wrote index.html.`);
    }
    return record(dir, i.options, progress, ctx.signal);
  });
}

/* ---------------- render ---------------- */

async function render(i: RenderInput, ctx: Ctx): Promise<RenderResult> {
  const start = readFileSync(i.previous);
  const dir = freshDir(i);
  writeFileSync(join(dir, "index.html"), start);
  const progress = join(dir, "progress.jsonl");
  return withSteps(progress, ctx, () => record(dir, i.options, progress, ctx.signal));
}
