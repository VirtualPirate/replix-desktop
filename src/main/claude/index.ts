// The job manager: runs Claude Code / render jobs and turns their progress into JobEvents.
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import type { JobKind, LogLine, ProductView, ProtectedItem, Scene, SceneCore, VideoSettings } from "@shared/types";
import type { AnalyzeInput, ChatInput, DescribeInput, FilmInput, JobEvent, JobInfo, JobInputs, JobResults, PlanInput, RefreshInput, ReimagineInput, RenderInput, RenderResult } from "@shared/ipc";
import { analysisDir, demoDir, projectDir, skillDir, versionDir, viewsDir } from "../paths";
import { renderCommand, renderFilm, snapshotView } from "../render";
import { ffmpegPath, ffprobePath } from "../render/ffmpeg";
import { JobError, installSkill, isAbort, runClaude, shellEnv } from "./run";
import { CHAT_SYSTEM, SYSTEM, chatPrompt, describePrompt, planPrompt, reimaginePrompt } from "./prompts";
import { VOICE_NAMES, applyEdits, baseFilm, parseChatReply, repairFx, repairScene, repairScenes, validateAnalysis, validateOps, visibleReply, type Film, type Snapshot } from "./validate";

export type Emit = (e: JobEvent) => void;
type DOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Body = DOmit<JobEvent, keyof JobInfo>;
type Ctx = { send: (e: Body) => void; signal: AbortSignal };

const jobs = new Map<string, { info: JobInfo; ctrl: AbortController }>();

export function startJob<K extends JobKind>(kind: K, input: JobInputs[K], emit: Emit): { jobId: string } {
  const jobId = randomUUID();
  const extra = input as { demoId?: string; version?: number; fromVersion?: number; sizeId?: "9x16" | "1x1" };
  const info: JobInfo = {
    jobId,
    kind,
    projectId: input.projectId,
    demoId: extra.demoId,
    startedAt: Date.now(),
    // Lets a reloaded window tell a size render from a teaser, and which version a render becomes.
    ...(extra.sizeId ? { sizeId: extra.sizeId, version: extra.fromVersion } : extra.version !== undefined ? { version: extra.version } : {}),
  };
  const ctrl = new AbortController();
  jobs.set(jobId, { info, ctrl });
  // A hung CLI or render must not keep a demo "creating" forever.
  let timedOut = false;
  const limit = TIME_LIMIT_MIN[kind];
  const timer = setTimeout(() => ((timedOut = true), ctrl.abort()), limit * 60_000);
  let closed = false;
  const send = (e: Body) => {
    if (closed) return;
    if (e.type === "done" || e.type === "error" || e.type === "cancelled") closed = true;
    emit({ ...info, ...e } as JobEvent);
  };
  const run = runners[kind] as (i: JobInputs[K], c: Ctx) => Promise<JobResults[K]>;
  // setImmediate: the caller gets its jobId before the first event.
  setImmediate(() =>
    run(input, { send, signal: ctrl.signal })
      .then((result) => send({ type: "done", result }))
      .catch((err) => {
        if (timedOut) return send({ type: "error", message: `This took longer than ${limit} minutes, so Replix stopped it. Try again.` });
        if (isAbort(err) || ctrl.signal.aborted) return send({ type: "cancelled" });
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

const TIME_LIMIT_MIN: Record<JobKind, number> = { analyze: 60, film: 60, render: 30, refresh: 20, plan: 5, chat: 5, reimagine: 5, describe: 5 };

export function cancelJob(jobId: string): void {
  jobs.get(jobId)?.ctrl.abort();
}
export function listJobs(): JobInfo[] {
  return [...jobs.values()].map((j) => j.info);
}
/** Kill every running job (app quit). */
export function cancelAll(): void {
  for (const j of jobs.values()) j.ctrl.abort();
}

/* ---------------- helpers ---------------- */

const q = (p: string) => (/[^\w@%+=:,./-]/.test(p) ? `"${p.replace(/(["\\$`])/g, "\\$1")}"` : p);
const readJson = (p: string) => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const writeJson = (p: string, v: unknown) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(v, null, 2));
};

const found = (f: () => string, name: string) => {
  try {
    return f();
  } catch {
    return name;
  }
};
const ffmpeg = () => found(ffmpegPath, "ffmpeg");
const ffprobe = () => found(ffprobePath, "ffprobe");

/** Command lines the skill runs (job.json `tools`). */
function tools(skill: string, progress: string) {
  return {
    render: renderCommand(),
    ffmpeg: q(ffmpeg()),
    ffprobe: q(ffprobe()),
    progress: `node ${q(join(skill, "scripts", "progress.mjs"))} ${q(progress)}`,
    check: `node ${q(join(skill, "scripts", "check.mjs"))}`,
  };
}
/** Extra Bash prefixes a skill job may run: the render CLI, ffmpeg/ffprobe by absolute path, the skill's own scripts. */
const skillBash = (skill: string) => [renderCommand(), q(ffmpeg()), q(ffprobe()), ...["progress.mjs", "check.mjs"].map((f) => `node ${q(join(skill, "scripts", f))}`)];

const SKIP = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "coverage", ".turbo", ".cache", "vendor", "target", ".venv", "venv", "__pycache__", ".svelte-kit", ".nuxt", ".output", ".idea", ".vscode"]);
/** Files a person would call "the code" (skips dependencies and build output). */
// ponytail: fixed skip list, read .gitignore if counts look off for some stacks.
export function countFiles(dir: string, limit = 200_000): number {
  let n = 0;
  const walk = (d: string) => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (n >= limit) return;
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) walk(join(d, e.name));
      } else if (e.isFile() && e.name !== ".DS_Store") n++;
    }
  };
  walk(dir);
  return n;
}

/** Follows a progress.jsonl as it grows (fs.watch for latency, polling as the fallback). */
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
  let watcher: FSWatcher | null = null;
  try {
    watcher = watch(dirname(file), (_e, name) => name === basename(file) && drain());
  } catch {
    /* polling only */
  }
  const timer = setInterval(drain, 500);
  return {
    stop() {
      drain();
      watcher?.close();
      clearInterval(timer);
    },
  };
}

/** The "Reading your code…" log: finished lines accumulate, the active line stays last. */
function logList(ctx: Ctx) {
  const done: string[] = [];
  let active: string | null = null;
  const emit = () => ctx.send({ type: "log", lines: [...done.map((label): LogLine => ({ label, state: "done" })), ...(active ? [{ label: active, state: "active" as const }] : [])] });
  return {
    log(label: string) {
      done.push(label);
      emit();
    },
    active(label: string | null) {
      active = label;
      emit();
    },
    finish() {
      active = null;
      emit();
    },
  };
}

/** Serialises snapshots (one offscreen renderer at a time) and remembers the results. */
function snapshotter(dir: string, suffix: string) {
  const snaps: Record<string, Snapshot> = {};
  let chain: Promise<unknown> = Promise.resolve();
  const take = (id: string, then?: (s: Snapshot) => void) =>
    (chain = chain.then(async () => {
      if (!/^[a-z0-9][a-z0-9-]*$/i.test(id)) return;
      const html = join(dir, `${id}${suffix}.html`);
      if (!existsSync(html)) return;
      const image = join(dir, `${id}${suffix}.png`);
      try {
        // snapshotView takes the HTML itself (views are self-contained), like the render CLI passes it.
        const targets = await snapshotView(readFileSync(html, "utf8"), image, join(dir, `${id}${suffix}.targets.json`));
        snaps[id] = { html, image, targets };
        then?.(snaps[id]);
      } catch (e) {
        console.error(`[jobs] snapshot ${id} failed`, e);
      }
    }));
  return { snaps, take, settle: () => chain };
}

const titleCase = (id: string) => id.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/* ---------------- analyze ---------------- */

async function analyze(i: AnalyzeInput, ctx: Ctx): Promise<JobResults["analyze"]> {
  if (!i.folder || !existsSync(i.folder)) throw new JobError("The project folder can't be found. Check that it still exists, then try again.");
  const pdir = projectDir(i.projectId);
  const out = analysisDir(i.projectId);
  const vdir = viewsDir(i.projectId);
  const log = logList(ctx);
  log.active("Connected to Claude Code");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(vdir, { recursive: true });
  const skill = installSkill(skillDir(), pdir);
  const fileCount = countFiles(i.folder);
  const progress = join(out, "progress.jsonl");
  writeFileSync(progress, "");
  const jobFile = join(out, "job.json");
  writeJson(jobFile, { mode: "analyze", projectDir: i.folder, outDir: out, appUrl: i.appUrl, fileCount, progress, skillDir: skill, tools: tools(skill, progress), limits: { maxViews: 8 } });

  const names: Record<string, string> = {};
  const shots = snapshotter(vdir, "");
  const announce = (s: Snapshot, id: string) =>
    ctx.send({ type: "view", view: { id, name: names[id] ?? titleCase(id), path: "", line: "", html: s.html, image: s.image, targets: s.targets, defaultTarget: s.targets[0]?.id ?? "", sourceFiles: [], updatedAt: Date.now() } });
  const t = tail(progress, (o) => {
    if (o.t === "log" && typeof o.label === "string") log.log(o.label);
    else if (o.t === "active" && typeof o.label === "string") log.active(o.label);
    else if (o.t === "view" && typeof o.id === "string") {
      const id = o.id;
      if (typeof o.name === "string") names[id] = o.name;
      void shots.take(id, (s) => announce(s, id));
    } else if (o.t === "counts") ctx.send({ type: "counts", screens: Number(o.screens) || 0, features: Number(o.features) || 0, workflows: Number(o.workflows) || 0 });
  });
  try {
    await runClaude({
      prompt: `/replix-demo-video analyze ${jobFile}`,
      cwd: pdir,
      logFile: join(out, "claude.log"),
      signal: ctx.signal,
      onInit: () => {
        log.log("Connected to Claude Code");
        log.active("Reading your code");
      },
      skill: { folder: i.folder, bash: skillBash(skill) },
    });
  } finally {
    t.stop();
  }
  await shots.settle();

  const raw = readJson(join(out, "analysis.json"));
  if (!raw) throw new JobError("Claude Code finished without writing what it learned about your product. Try again.");
  // Views Claude wrote but never announced (or announced before a later fix) get a final snapshot.
  for (const v of Array.isArray(raw.views) ? raw.views : []) {
    if (typeof v?.id !== "string") continue;
    const html = join(vdir, `${v.id}.html`);
    const png = join(vdir, `${v.id}.png`);
    if (existsSync(html) && (!shots.snaps[v.id] || !existsSync(png) || statSync(html).mtimeMs > statSync(png).mtimeMs)) void shots.take(v.id);
  }
  await shots.settle();
  let analysis;
  try {
    analysis = validateAnalysis(raw, shots.snaps, fileCount, basename(i.folder));
  } catch {
    throw new JobError("Claude Code couldn't transcribe any screens of this product. Try again.");
  }
  writeJson(join(out, "analysis.final.json"), analysis);
  log.finish();
  return analysis;
}

/* ---------------- tool-less prompts ---------------- */

const promptCwd = (projectId: string) => {
  const d = projectDir(projectId);
  mkdirSync(d, { recursive: true });
  return d;
};
const promptLog = (projectId: string, demoId: string, kind: string) => join(demoDir(projectId, demoId), "logs", `${kind}.log`);

async function plan(i: PlanInput, ctx: Ctx): Promise<JobResults["plan"]> {
  const p = planPrompt(i);
  const r = await runClaude({ prompt: p.prompt, jsonSchema: p.schema, systemPrompt: SYSTEM, effort: "medium", cwd: promptCwd(i.projectId), logFile: promptLog(i.projectId, i.demoId, "plan"), signal: ctx.signal });
  const scenes = (r.structured as { scenes?: unknown })?.scenes;
  if (!Array.isArray(scenes) || !scenes.length) throw new JobError("Claude Code didn't return a storyboard. Try again.");
  return { scenes: repairScenes(scenes, i.analysis, i.brief.seconds) };
}

async function chat(i: ChatInput, ctx: Ctx): Promise<JobResults["chat"]> {
  let full = "";
  let sent = 0;
  const r = await runClaude({
    prompt: chatPrompt(i),
    systemPrompt: CHAT_SYSTEM,
    effort: "low",
    cwd: promptCwd(i.projectId),
    logFile: promptLog(i.projectId, i.demoId, "chat"),
    signal: ctx.signal,
    onText: (d) => {
      full += d;
      const vis = visibleReply(full);
      if (vis.length > sent) {
        ctx.send({ type: "text", delta: vis.slice(sent) });
        sent = vis.length;
      }
    },
  });
  const parsed = parseChatReply(r.text || full);
  const reply = parsed.reply || "Done.";
  if (!sent) ctx.send({ type: "text", delta: reply });
  return { reply, ops: validateOps(parsed.ops, i.scenes, i.analysis, i.phase) };
}

async function reimagine(i: ReimagineInput, ctx: Ctx): Promise<JobResults["reimagine"]> {
  const scene = i.scenes[i.index];
  if (!scene) throw new JobError("That scene no longer exists.");
  const p = reimaginePrompt(i);
  const r = await runClaude({ prompt: p.prompt, jsonSchema: p.schema, systemPrompt: SYSTEM, effort: "low", cwd: promptCwd(i.projectId), logFile: promptLog(i.projectId, i.demoId, "reimagine"), signal: ctx.signal });
  const s = r.structured as { title?: string; narration?: string; fx?: unknown } | null;
  const view = i.analysis.views.find((v) => v.id === scene.screen) ?? i.analysis.views[0];
  return { scene: { title: s?.title?.trim() || scene.title, narration: s?.narration?.trim() || scene.narration, fx: repairFx(s?.fx, view) } };
}

async function describe(i: DescribeInput, ctx: Ctx): Promise<JobResults["describe"]> {
  const p = describePrompt(i);
  const r = await runClaude({ prompt: p.prompt, jsonSchema: p.schema, systemPrompt: SYSTEM, effort: "low", cwd: promptCwd(i.projectId), logFile: promptLog(i.projectId, i.demoId, "describe"), signal: ctx.signal });
  if (!r.structured) throw new JobError("Claude Code didn't return a scene. Try again.");
  return { scene: repairScene(r.structured, i.analysis) };
}

/* ---------------- film / render ---------------- */

/** "Creating your video" log + progress, driven by progress.jsonl (prototype: creatingState). */
function creatingProgress(ctx: Ctx, product: string, scenes: { title: string }[], s: VideoSettings, prepared: boolean) {
  const n = scenes.length;
  const tail: { step: string; label: string }[] = [
    ...(s.voice !== "none" ? [{ step: "narration", label: `Adding narration (${VOICE_NAMES[s.voice]})` }] : []),
    ...(s.music !== "none" ? [{ step: "music", label: "Adding music" }] : []),
    ...(s.captions ? [{ step: "captions", label: "Adding captions" }] : []),
    { step: "final", label: "Final touches" },
  ];
  const labels = [`Opening ${product}`, ...scenes.map((sc, i) => `Filming scene ${i + 1} of ${n} · ${sc.title}`), ...tail.map((x) => x.label)];
  let stage = prepared ? 1 : 0;
  let pct = 0;
  const started = Date.now();
  const emit = () => {
    ctx.send({ type: "log", lines: labels.map((label, i) => ({ label, state: i < stage ? "done" : i === stage ? "active" : "waiting" })) });
    const filmed = Math.max(0, Math.min(n, stage - 1));
    ctx.send({ type: "progress", pct, filming: Math.min(n - 1, filmed), filmed });
  };
  // While Claude prepares the film there is no measurable progress: creep toward 20%.
  const creep = setInterval(() => {
    if (stage > 0) return;
    const e = (Date.now() - started) / 1000;
    pct = Math.max(pct, 0.2 * (e / (e + 120)));
    emit();
  }, 2000);
  emit();
  return {
    line(o: Record<string, unknown>) {
      if (o.t === "scene" && typeof o.index === "number") stage = Math.max(stage, 1 + Math.min(n - 1, Math.max(0, o.index)));
      else if (o.t === "step" && typeof o.step === "string") {
        const k = tail.findIndex((x) => x.step === o.step);
        if (k >= 0) stage = Math.max(stage, 1 + n + k);
        else if (["narration", "music", "captions"].includes(o.step)) stage = Math.max(stage, 1 + n); // skipped line: filming is over
      } else if (o.t === "pct" && typeof o.pct === "number") {
        if (stage === 0) stage = 1; // the renderer started
        pct = Math.max(pct, (prepared ? 0 : 0.2) + (prepared ? 1 : 0.8) * Math.min(1, o.pct));
      } else return;
      emit();
    },
    finish() {
      clearInterval(creep);
      stage = labels.length;
      pct = 1;
      emit();
    },
    stop: () => clearInterval(creep),
  };
}

function probeDuration(video: string): Promise<number> {
  return shellEnv().then(
    (env) =>
      new Promise((resolve) =>
        execFile(ffprobe(), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video], { env, timeout: 15000 }, (err, out) => resolve(err ? 0 : Number(String(out).trim()) || 0)),
      ),
  );
}

function grabThumb(video: string, at: number, thumb: string): Promise<void> {
  return shellEnv().then(
    (env) => new Promise((resolve) => execFile(ffmpeg(), ["-y", "-loglevel", "error", "-ss", String(at), "-i", video, "-frames:v", "1", "-q:v", "3", thumb], { env, timeout: 30000 }, () => resolve())),
  );
}

const sceneCore = (s: Scene) => ({ id: s.id, title: s.title, duration: s.duration, narration: s.narration, screen: s.screen, fx: s.fx }) satisfies SceneCore & { id: string };

async function film(i: FilmInput, ctx: Ctx): Promise<JobResults["film"]> {
  if (!i.scenes.length) throw new JobError("The storyboard is empty. Add a scene, then create the video.");
  const pdir = projectDir(i.projectId);
  const dir = versionDir(i.projectId, i.demoId, i.version);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, "out"), { recursive: true });
  mkdirSync(join(dir, "views"), { recursive: true });
  const skill = installSkill(skillDir(), pdir);
  const out = { film: join(dir, "film.json"), video: join(dir, "out", "video.mp4"), thumb: join(dir, "out", "thumb.jpg"), result: join(dir, "result.json") };
  const progress = join(dir, "progress.jsonl");
  writeFileSync(progress, "");
  const product = i.analysis.productName;
  const prev = i.basedOn != null ? versionDir(i.projectId, i.demoId, i.basedOn) : null;
  const views = Object.fromEntries(i.analysis.views.map((v) => [v.id, v.html]));
  const jobFile = join(dir, "job.json");
  writeJson(jobFile, {
    mode: "film",
    jobDir: dir,
    projectDir: i.folder,
    analysisDir: analysisDir(i.projectId),
    viewsDir: viewsDir(i.projectId),
    product: { name: product, summary: i.analysis.summary },
    login: i.login,
    brief: i.brief,
    scenes: i.scenes.map(sceneCore),
    settings: i.settings,
    format: i.format,
    previous: prev && existsSync(join(prev, "film.json")) ? prev : null,
    film: baseFilm(i.scenes, i.settings, i.format, product, views),
    out,
    progress,
    skillDir: skill,
    tools: tools(skill, progress),
  });

  const cp = creatingProgress(ctx, product, i.scenes, i.settings, false);
  const t = tail(progress, (o) => cp.line(o));
  let claudeError: unknown = null;
  try {
    await runClaude({ prompt: `/replix-demo-video film ${jobFile}`, cwd: pdir, logFile: join(dir, "claude.log"), signal: ctx.signal, skill: { folder: i.folder, bash: skillBash(skill) } });
  } catch (e) {
    if (isAbort(e) || ctx.signal.aborted) {
      t.stop();
      cp.stop();
      throw e;
    }
    claudeError = e; // a film.json or video may still be usable
  }
  let duration = 0;
  try {
    if (!existsSync(out.video)) {
      if (!existsSync(out.film)) {
        if (claudeError) throw claudeError;
        throw new JobError("Claude Code finished without preparing the film. Try again.");
      }
      // Claude prepared the film but didn't render it: render it ourselves.
      const r: RenderResult = await renderFilm({ film: out.film, format: i.format, out: out.video, thumb: out.thumb, progress, signal: ctx.signal });
      duration = r.duration;
    }
  } finally {
    t.stop();
    cp.stop();
  }
  if (!duration) duration = (await probeDuration(out.video)) || i.scenes.reduce((s, x) => s + x.duration, 0);
  if (!existsSync(out.thumb)) await grabThumb(out.video, Math.min(i.scenes[0].duration / 2, duration / 2), out.thumb);
  const result = readJson(out.result);
  const prot: ProtectedItem[] = (Array.isArray(result?.protected) ? result.protected : [])
    .filter((p: { text?: unknown }) => typeof p?.text === "string" && p.text.trim())
    .map((p: { text: string; scene?: unknown }) => ({ text: p.text.trim(), scene: Math.max(1, Math.min(i.scenes.length, Math.round(Number(p.scene) || 1))) }));
  cp.finish();
  return { video: out.video, thumb: out.thumb, duration, protected: prot };
}

async function render(i: RenderInput, ctx: Ctx): Promise<JobResults["render"]> {
  const from = versionDir(i.fromProjectId ?? i.projectId, i.fromDemoId ?? i.demoId, i.fromVersion);
  const src = readJson(join(from, "film.json")) as Film | null;
  if (!src) throw new JobError("This version can't be re-rendered because its prepared film is missing. Create the video again instead.");
  if (!i.sizeId && i.version == null) throw new JobError("Missing version number for the new render.");
  const dir = i.sizeId ? from : versionDir(i.projectId, i.demoId, i.version!);
  mkdirSync(join(dir, "out"), { recursive: true });
  // Relative view paths are relative to the source film.json; make them absolute before moving it.
  src.views = Object.fromEntries(Object.entries(src.views ?? {}).map(([id, p]) => [id, isAbsolute(p) ? p : join(from, p)]));
  const film = applyEdits(src, i.scenes, i.settings, (id) => join(viewsDir(i.projectId), `${id}.html`), i.format);
  const filmFile = join(dir, i.sizeId ? `film-${i.sizeId}.json` : "film.json");
  writeJson(filmFile, film);
  if (!i.sizeId && existsSync(join(from, "result.json"))) writeFileSync(join(dir, "result.json"), readFileSync(join(from, "result.json")));
  const video = join(dir, "out", i.sizeId ? `video-${i.sizeId}.mp4` : "video.mp4");
  const thumb = join(dir, "out", "thumb.jpg");
  const progress = join(dir, i.sizeId ? `progress-${i.sizeId}.jsonl` : "progress.jsonl");
  writeFileSync(progress, "");
  const cp = creatingProgress(ctx, film.product?.name ?? "", i.scenes, i.settings, true);
  const t = tail(progress, (o) => cp.line(o));
  try {
    const r = await renderFilm({ film: filmFile, format: i.format, out: video, thumb: i.sizeId ? undefined : thumb, progress, signal: ctx.signal });
    cp.finish();
    return { video: r.video || video, thumb: i.sizeId ? thumb : r.thumb || thumb, duration: r.duration || (await probeDuration(video)) };
  } finally {
    t.stop();
    cp.stop();
  }
}

/* ---------------- refresh ---------------- */

async function refresh(i: RefreshInput, ctx: Ctx): Promise<JobResults["refresh"]> {
  const pdir = projectDir(i.projectId);
  const out = analysisDir(i.projectId);
  const vdir = viewsDir(i.projectId);
  const targets = i.analysis.views.filter((v) => i.viewIds.includes(v.id));
  if (!targets.length) throw new JobError("Those screens aren't part of this project anymore.");
  for (const v of targets) rmSync(join(vdir, `${v.id}.next.html`), { force: true });
  const skill = installSkill(skillDir(), pdir);
  const progress = join(out, "refresh-progress.jsonl");
  writeFileSync(progress, "");
  const jobFile = join(out, "refresh-job.json");
  writeJson(jobFile, {
    mode: "refresh",
    projectDir: i.folder,
    outDir: out,
    viewsDir: vdir,
    views: targets.map((v) => ({ id: v.id, name: v.name, path: v.path, sourceFiles: v.sourceFiles })),
    changedFiles: i.changedFiles,
    progress,
    skillDir: skill,
    tools: tools(skill, progress),
  });
  const log = logList(ctx);
  log.active("Connected to Claude Code");
  const shots = snapshotter(vdir, ".next");
  const t = tail(progress, (o) => {
    if (o.t === "log" && typeof o.label === "string") log.log(o.label);
    else if (o.t === "active" && typeof o.label === "string") log.active(o.label);
    else if (o.t === "view" && typeof o.id === "string") void shots.take(o.id, () => log.log(`Updated ${targets.find((v) => v.id === o.id)?.name ?? o.id}`));
  });
  try {
    await runClaude({
      prompt: `/replix-demo-video refresh ${jobFile}`,
      cwd: pdir,
      logFile: join(out, "refresh-claude.log"),
      signal: ctx.signal,
      onInit: () => {
        log.log("Connected to Claude Code");
        log.active("Reading what changed");
      },
      skill: { folder: i.folder, bash: skillBash(skill) },
    });
  } finally {
    t.stop();
  }
  for (const v of targets) if (!shots.snaps[v.id]) void shots.take(v.id);
  await shots.settle();
  const views: ProductView[] = targets
    .filter((v) => shots.snaps[v.id])
    .map((v) => {
      const s = shots.snaps[v.id];
      const ok = s.targets.filter((x) => x.w > 0 && x.h > 0);
      // Unique names: Approve points the analysis at these, and the next refresh rewrites the .next files.
      const stamp = `${v.id}.r${Date.now().toString(36)}`;
      const html = join(vdir, `${stamp}.html`);
      const image = join(vdir, `${stamp}.png`);
      copyFileSync(s.html, html);
      copyFileSync(s.image, image);
      return { ...v, html, image, targets: ok, defaultTarget: ok.some((x) => x.id === v.defaultTarget) ? v.defaultTarget : (ok[0]?.id ?? ""), updatedAt: Date.now() };
    });
  if (!views.length) throw new JobError("Claude Code couldn't update the changed screens. Try again.");
  log.finish();
  return { views };
}

const runners: { [K in JobKind]: (i: JobInputs[K], c: Ctx) => Promise<JobResults[K]> } = { analyze, plan, chat, reimagine, describe, film, render, refresh };

// Test hook: e2e/jobs.check.mjs drives jobs from the main process (Playwright electronApp.evaluate).
if (process.env.REPLIX_E2E) Object.assign(globalThis, { __replixJobs: { startJob, cancelJob, listJobs } });
