// The job manager. A make job runs the model's agent, Claude Code or Codex (the skill writes index.html),
// and renders it; a render job renders the latest index.html with new options. Both write v<N>/progress.jsonl,
// whose step lines become the run card's steps. An export job renders a version at twice its size into v<N>/4k/
// (its own progress.jsonl: the export card's steps) and copies it where the user picked. A style job runs Claude Code
// with the writer skill on a user style's video (styles/<id>/pass<N>/progress.jsonl) and test-renders what it made.
import { randomUUID } from "node:crypto";
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { Agent, JobKind, Options, Step, UserStyle } from "@shared/types";
import type { ExportInput, JobEvent, JobInfo, JobInputs, MakeInput, RenderInput, RenderResult, StyleInput } from "@shared/ipc";
import { agentOf, modelAgent, recommendedModel } from "@shared/options";
import { foundCli } from "../cli";
import * as db from "../db";
import { CUSTOM_SKILL, builtinSkillDirs, export4kFile, passDir, projectDir, resourcesDir, skillDir, styleDir, versionDir, writerSkillDir } from "../paths";
import { renderCommand, renderInChild, shellQuote as q, type VideoOptions, type VideoResult } from "../render";
import { ffmpegPath } from "../render/ffmpeg";
import { probeVideo } from "../styles";
import { readAssets, readRegular, serveChecks, writeAssets } from "./checks";
import { JobError, installSkill, isAbort, runClaude, type RunOptions } from "./run";
import { runCodex } from "./codex";

/** What differs per agent: where it finds project skills, how it runs and is prompted, its log, and whether it runs
 *  in an OS sandbox (`sandboxed`). Codex's writes anywhere in its cwd and can't start the render engine (on macOS,
 *  Electron aborts under its Seatbelt profile): it gets v<N>/work/ as its cwd, and Replix runs its checks (checks.ts). */
const RUNNERS: Record<Agent, { root: string; run: (o: RunOptions) => Promise<void>; prompt: (skill: string, job: string) => string; log: string; sandboxed: boolean }> = {
  claude: { root: ".claude", run: runClaude, prompt: (skill, job) => `/${basename(skill)} ${job}`, log: "claude.log", sandboxed: false },
  // A linked mention picks this copy even when the user has a skill of the same name. A space in the path is fine
  // (Codex 0.163); `<path>` or a relative path isn't.
  codex: { root: ".agents", run: runCodex, prompt: (skill, job) => `[$${basename(skill)}](${join(skill, "SKILL.md")}) ${job}`, log: "codex.log", sandboxed: true },
};

type Emit = (e: JobEvent) => void;
type DOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Body = DOmit<JobEvent, keyof JobInfo>;
type Ctx = { send: (e: Body) => void; signal: AbortSignal };

/** `stopped`: aborted by the user's Stop (cancelJob), not by a deletion or quitting. `ended`: once it has finished. */
const jobs = new Map<string, { info: JobInfo; ctrl: AbortController; stopped: boolean; ended: Promise<void> }>();
const TIME_LIMIT_MIN: Record<JobKind, number> = { make: 60, render: 30, export: 90, style: 180 };

export function startJob<K extends JobKind>(kind: K, input: JobInputs[K], emit: Emit): { jobId: string } {
  const jobId = randomUUID();
  // A style job's "demo" is the style, its version the pass.
  const si = kind === "style" ? (input as StyleInput) : null;
  const bi = input as MakeInput;
  const info: JobInfo = si
    ? { jobId, kind, projectId: "", demoId: si.styleId, runId: si.runId, version: si.pass }
    : { jobId, kind, projectId: bi.projectId, demoId: bi.demoId, runId: bi.runId, version: bi.version };
  const ctrl = new AbortController();
  let end = () => {};
  const job = { info, ctrl, stopped: false, ended: new Promise<void>((r) => (end = r)) };
  jobs.set(jobId, job);
  if (si) styleRun(si.styleId, { type: "making", ...si });
  // A hung CLI or render must not keep a run card spinning forever.
  let timedOut = false;
  const limit = TIME_LIMIT_MIN[kind];
  const timer = setTimeout(() => ((timedOut = true), ctrl.abort()), limit * 60_000);
  let closed = false;
  const send = (e: Body) => {
    if (closed) return;
    if (e.type !== "steps") closed = true;
    // A style's row first, then the event: the renderer may list the styles on it.
    if (si) styleRun(si.styleId, e);
    emit({ ...info, ...e } as JobEvent);
  };
  const run = (kind === "make" ? make : render) as (i: JobInputs[K], c: Ctx) => Promise<RenderResult>;
  // An export ends with the file it saved, a style with its row, make and render with the version.
  const work = (c: Ctx): Promise<Body> =>
    kind === "export"
      ? exportVideo(input as ExportInput, c).then((path) => ({ type: "exported", path }))
      : si
        ? makeStyle(si, c).then((style) => ({ type: "styled", style }))
        : run(input, c).then((result) => ({ type: "done", result }));
  // setImmediate: the caller gets its jobId before the first event.
  setImmediate(() =>
    work({ send, signal: ctrl.signal })
      .then(send)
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
        end();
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

/** Ends a style's job without an event (the style is being deleted); resolves once it has. */
export async function endStyleJob(styleId: string): Promise<void> {
  const ending = [...jobs.values()].filter((j) => j.info.kind === "style" && j.info.demoId === styleId);
  for (const j of ending) j.ctrl.abort();
  await Promise.all(ending.map((j) => j.ended));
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

/** Runs `work` while `{"t":"step","label","detail"?}` lines in fresh progress files become steps: the newest is
 *  current, the rest done. A line with the last step's label replaces its detail ("5 of 10") instead of adding a step.
 *  Several files: a sandboxed agent's own and the render's (make). */
async function withSteps<T>(progress: string[], ctx: Ctx, work: () => Promise<T>): Promise<T> {
  for (const f of progress) writeFileSync(f, "");
  const lines: Omit<Step, "done">[] = [];
  const send = (finished: boolean) => ctx.send({ type: "steps", steps: lines.map((l, k) => ({ ...l, done: finished || k < lines.length - 1 })) });
  const tails = progress.map((f) =>
    tail(f, (o) => {
      if (o.t !== "step" || typeof o.label !== "string" || !o.label.trim()) return;
      const label = o.label.trim();
      const detail = typeof o.detail === "string" ? o.detail.trim().slice(0, 40) : "";
      const line = detail ? { label, detail } : { label };
      if (lines.at(-1)?.label === label) lines[lines.length - 1] = line;
      else lines.push(line);
      send(false);
    }),
  );
  const stop = () => tails.forEach((t) => t.stop());
  try {
    const result = await work();
    stop();
    send(true);
    return result;
  } finally {
    stop();
  }
}

/** renderInChild; a failed render is the job's error ("Rendering failed: …"). */
async function rendered(o: VideoOptions & { signal: AbortSignal }): Promise<VideoResult> {
  try {
    return await renderInChild(o);
  } catch (e) {
    if (isAbort(e) || o.signal.aborted) throw e;
    const msg = String((e as Error)?.message ?? e);
    throw new JobError(/^Rendering failed/.test(msg) ? msg : `Rendering failed: ${msg}`);
  }
}

/** Renders v<N>/index.html into v<N>/video.mp4 (the render CLI appends its steps to `progress`). */
async function record(dir: string, options: Options, progress: string, signal: AbortSignal): Promise<RenderResult> {
  const html = join(dir, "index.html");
  const r = await rendered({ html, options, out: join(dir, "video.mp4"), progress, signal });
  return { html, video: r.video, thumb: r.thumb, frame: r.frame, duration: r.duration, caption: r.caption };
}

/* ---------------- make ---------------- */

async function make(i: MakeInput, ctx: Ctx): Promise<RenderResult> {
  try {
    if (!statSync(i.folder).isDirectory()) throw new Error();
  } catch {
    throw new JobError("The project folder can't be found. Check that it still exists, then try again.");
  }
  const agent = modelAgent(i.model);
  const runner = RUNNERS[agent];
  // Read before freshDir: the starting point must survive even if it lives in v<N>/.
  const start = readFileSync(i.previous ?? join(skillDir(i.style), "assets", "skeleton.html"));
  // Its images too: the previous version's assets/, or for v1 the skeleton's own (a style's backdrop photo).
  const startAssets = readAssets(i.previous ?? join(skillDir(i.style), "assets", "skeleton.html"));
  const dir = freshDir(i);
  // A sandboxed agent can write anywhere in its cwd, links included: it gets work/, so nothing Replix writes after
  // it (index.html, the video, the render's steps, the stills) can be a link it planted. Claude Code's rules let it
  // write only `out` in the project dir.
  const work = runner.sandboxed ? join(dir, "work") : null;
  const cwd = work ?? projectDir(i.projectId);
  const skill = installSkill(skillDir(i.style), cwd, runner.root);
  const html = join(dir, "index.html");
  const out = work ? join(work, "index.html") : html;
  writeFileSync(out, start);
  writeAssets(out, startAssets);
  const progress = join(dir, "progress.jsonl");
  const agentProgress = work ? join(work, "progress.jsonl") : progress;
  // The stills the agent checks are composed with the user's options (format, captions, zoom).
  const optionsFile = join(dir, "options.json");
  writeFileSync(optionsFile, JSON.stringify(i.options, null, 2));
  const stills = join(dir, "stills");
  const cli = renderCommand();
  const progressCmd = `node ${q(join(skill, "scripts", "progress.mjs"))}`;
  // Whole, repo and folder included: Claude Code's Bash rule allows this exact prefix, so it can copy only from the
  // repo and only into the page's assets/.
  const imageCmd = `node ${q(join(resourcesDir(), "skill", "image.mjs"))} ${q(i.folder)} ${q(join(dirname(out), "assets"))}`;
  const checks = work ? { requests: join(work, "checks"), answers: join(dir, "checks"), page: out, html, stills, options: optionsFile } : null;
  const checkCmd = checks ? `node ${q(join(resourcesDir(), "skill", "check.mjs"))} ${q(checks.requests)} ${q(checks.answers)}` : null;
  const jobFile = join(dir, "job.json");
  // Where the skill answers a prompt the page can't do (another style, a render option) instead of writing out.
  const reply = join(work ?? dir, "reply.txt");
  writeFileSync(
    jobFile,
    JSON.stringify(
      {
        style: i.style,
        prompt: i.prompt,
        history: i.history,
        images: i.images,
        ...(i.previous ? { previous: i.previous } : {}),
        out,
        reply,
        length: i.options.length,
        options: i.options,
        changed: i.changed,
        repo: i.folder,
        progress: agentProgress,
        tools: {
          progress: `${progressCmd} ${q(agentProgress)}`,
          timeline: checkCmd ? `${checkCmd} timeline` : `${cli} timeline ${q(html)}`,
          frames: checkCmd ? `${checkCmd} frames` : `${cli} frames ${q(html)} ${q(stills)} --options ${q(optionsFile)}`,
          image: imageCmd,
        },
      },
      null,
      2,
    ),
  );
  // What a sandboxed agent left: plain files only (a link it planted or a FIFO is no page).
  const read = (file: string, limit: number) => {
    try {
      return work ? readRegular(file, limit) : readFileSync(file);
    } catch {
      return null;
    }
  };
  return withSteps([...new Set([agentProgress, progress])], ctx, async () => {
    const served = checks ? serveChecks(checks, ctx.signal) : null;
    try {
      await runner.run({ model: i.model, effort: i.effort, cwd, signal: ctx.signal, folder: i.folder, bash: [cli, progressCmd, imageCmd], prompt: runner.prompt(skill, jobFile), logFile: join(dir, runner.log) });
    } finally {
      await served?.stop();
    }
    const page = read(out, 64 << 20);
    if (!page || page.equals(start)) {
      const said = read(reply, 64 << 10)?.toString("utf8").trim().slice(0, 400); // none: it just stopped
      throw new JobError(said || `${agentOf(agent).name} stopped before it wrote index.html.`);
    }
    if (work) {
      writeFileSync(html, page);
      writeAssets(html, readAssets(out));
    }
    return record(dir, i.options, progress, ctx.signal);
  }).finally(() => {
    // The version keeps what a Claude Code one has (index.html, assets, stills, logs); work/ was the agent's scratch.
    if (checks) for (const f of [work!, checks.answers]) rmSync(f, { recursive: true, force: true });
  });
}

/* ---------------- render ---------------- */

async function render(i: RenderInput, ctx: Ctx): Promise<RenderResult> {
  const start = readFileSync(i.previous);
  const assets = readAssets(i.previous);
  const dir = freshDir(i);
  writeFileSync(join(dir, "index.html"), start);
  writeAssets(join(dir, "index.html"), assets);
  const progress = join(dir, "progress.jsonl");
  return withSteps([progress], ctx, () => record(dir, i.options, progress, ctx.signal));
}

/* ---------------- export ---------------- */

/** The version in 4K, rendered into v<N>/4k/ the first time (the render renames its mp4 into place at the end, so it
 *  is there only whole), then copied to `to`. Returns `to`. */
async function exportVideo(i: ExportInput, ctx: Ctx): Promise<string> {
  const out = export4kFile(i.html);
  const dir = dirname(out);
  if (!existsSync(out)) {
    // Without a whole video, 4k/ holds only what a stopped or quit render left (Stop kills the render's process
    // group mid-frame, before it removes its temp folder): it goes, before and after a render that doesn't finish.
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const progress = join(dir, "progress.jsonl");
    try {
      await withSteps([progress], ctx, () => rendered({ html: i.html, options: i.options, out, scale: 2, progress, signal: ctx.signal }));
    } catch (e) {
      rmSync(dir, { recursive: true, force: true });
      throw e;
    }
  }
  await copyFile(out, i.to);
  return i.to;
}

/* ---------------- style ---------------- */

/** The writer skill's step that reads the video file (its first). */
const PREP = "Cutting the video into frames";
const PURPOSES = ["Walkthrough", "Launch", "Explainer"];

/** A style's run in its row, as its job goes: making at the start, then steps, then failed or stopped (a finished
 *  pass writes the whole row itself). A deleted style's row is left alone. */
function styleRun(id: string, e: Body | ({ type: "making" } & StyleInput)): void {
  const s = db.getStyle(id);
  if (!s || s.removed) return;
  if (e.type === "making") db.putStyle({ ...s, run: { runId: e.runId, pass: e.pass, prompt: e.prompt, state: "making", steps: [], startedAt: Date.now() } });
  else if (!s.run) return;
  else if (e.type === "steps") db.putStyle({ ...s, run: { ...s.run, steps: e.steps } });
  else if (e.type === "error") db.putStyle({ ...s, run: { ...s.run, state: "failed", error: e.message } });
  else if (e.type === "stopped") db.putStyle({ ...s, run: { ...s.run, state: "stopped" } });
}

const isFile = (f: string) => {
  try {
    return statSync(f).isFile();
  } catch {
    return false;
  }
};

/** The pass's style.json, checked field by field (lengths clamped), or null. */
function styleJson(file: string): Pick<UserStyle, "description" | "purpose" | "bestFor" | "length" | "ownCamera"> | null {
  try {
    const j = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const text = (k: string, max: number) => (typeof j[k] === "string" ? (j[k] as string).trim().slice(0, max) : null);
    const [description, bestFor, length] = [text("description", 160), text("bestFor", 40), text("length", 20)];
    if (description === null || bestFor === null || length === null || !PURPOSES.includes(j.purpose as string) || typeof j.ownCamera !== "boolean") return null;
    return { description, purpose: j.purpose as string, bestFor, length, ownCamera: j.ownCamera };
  } catch {
    return null;
  }
}

/** One pass of a user style: Claude Code with the writer skill builds pass<N>/ (skill/, style.json, proof/) in the
 *  style's folder, then the proof is rendered. Returns the row with the pass. */
async function makeStyle(i: StyleInput, ctx: Ctx): Promise<UserStyle> {
  const row = db.getStyle(i.styleId);
  if (!row) throw new JobError("This style was deleted.");
  const dir = styleDir(row.id);
  // A retry starts the pass clean; ref/ (the prep's frames and reports) is outside it and kept.
  const out = passDir(row.id, i.pass);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  // A refine pass starts from the previous one's skill and proof (the writer can't run cp).
  const previous = row.pass >= 1 ? passDir(row.id, row.pass) : null;
  if (previous) for (const f of ["skill", "proof"]) if (existsSync(join(previous, f))) cpSync(join(previous, f), join(out, f), { recursive: true });
  try {
    await probeVideo(row.reference.file);
  } catch {
    ctx.send({ type: "steps", steps: [{ label: PREP, done: false }] });
    throw new JobError(`Couldn't read ${row.reference.name}. Choose another copy.`);
  }
  const writer = installSkill(writerSkillDir(), dir);
  const ref = join(dir, "ref");
  const proof = join(out, "proof");
  const progress = join(out, "progress.jsonl");
  const cli = renderCommand();
  const script = (name: string) => `node ${q(join(writer, "scripts", name))}`;
  // Whole prefixes: Claude Code's Bash rules allow exactly these, each with its files fixed.
  const tools = {
    progress: `${script("progress.mjs")} ${q(progress)}`,
    prep: `${script("prep.mjs")} ${q(ffmpegPath())} ${q(row.reference.file)} ${q(ref)}`,
    compose: `${script("compose.mjs")} ${q(proof)}`,
    timeline: `${cli} timeline`,
    frames: `${cli} frames`,
    video: `${cli} video`,
  };
  const jobFile = join(out, "job.json");
  writeFileSync(
    jobFile,
    JSON.stringify(
      {
        id: row.id,
        pass: i.pass,
        name: row.label,
        short: row.short,
        description: row.description,
        prompt: i.prompt,
        reference: row.reference.file,
        ref,
        out,
        ...(previous ? { previous } : {}),
        tryOn: { html: row.tryOn.html, title: row.tryOn.title },
        templates: builtinSkillDirs(),
        progress,
        tools,
      },
      null,
      2,
    ),
  );
  return withSteps([progress], ctx, async () => {
    await runClaude({ model: recommendedModel("claude", await foundCli("claude")), effort: "high", cwd: dir, signal: ctx.signal, bash: [cli, tools.progress, tools.prep, tools.compose], prompt: `/${basename(writer)} ${jobFile}`, logFile: join(out, "claude.log") });
    const skill = join(out, "skill", CUSTOM_SKILL);
    const meta = styleJson(join(out, "style.json"));
    if (!meta || ![join(skill, "SKILL.md"), join(skill, "assets", "skeleton.html"), join(skill, "scripts", "progress.mjs"), join(proof, "index.html")].every(isFile))
      throw new JobError("Claude Code stopped before the style was finished.");
    // Its own progress file, not tailed: the card stays on the skill's last step.
    const r = await rendered({ html: join(proof, "index.html"), options: { ...row.tryOn.options, fps: 30 }, out: join(proof, "video.mp4"), progress: join(proof, "progress.jsonl"), signal: ctx.signal });
    ctx.signal.throwIfAborted();
    const now = db.getStyle(row.id) ?? row; // renamed while it ran
    const done: UserStyle = { ...now, ...meta, description: now.description || meta.description, pass: i.pass, proof: r.video, run: null };
    db.putStyle(done);
    // Only the latest pass is kept.
    for (const f of readdirSync(dir)) if (/^pass\d+$/.test(f) && f !== `pass${i.pass}`) rmSync(join(dir, f), { recursive: true, force: true });
    return done;
  });
}
