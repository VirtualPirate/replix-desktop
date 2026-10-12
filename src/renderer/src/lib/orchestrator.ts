// Everything that starts backend work (jobs) from the UI goes through here.
// The page/ready-state code calls these by name, so keep the signatures. Job
// results are applied to the store in lib/jobs.ts by kind + demoId (not by
// closures), so a reload never loses one.
import type { AssetKind, ChatTurn, JobInputs } from "@shared/ipc";
import type { Demo, JobKind, ProjectRecord, Scene, VideoSettings } from "@shared/types";
import { api } from "./api";
import { findJob, jobsReady, track, waitFor, type LiveJob } from "./jobs";
import { useStore, videoFileName, type WatchState } from "./store";
import { fitToSeconds, makeScene } from "./storyboard";
import { useToast } from "./toast";

const TEASER_S = 15;

const st = () => useStore.getState();
const demoOf = (id: string) => st().demos.find((d) => d.id === id);
const projectOf = (d: Demo | undefined) => (d ? st().projects.find((p) => p.id === d.projectId) : undefined);
const onScreen = (d: Demo) => d.versions.find((v) => v.number === d.version);
const nextVersion = (d: Demo) => Math.max(0, ...d.versions.map((v) => v.number)) + 1;
const toast = (m: string) => useToast.getState().show(m);
const lastIsError = (d: Demo) => [...d.chat].reverse().find((m) => m.role !== "event")?.card === "error";

/** Jobs being started right now (callers check findJob first; this covers the moment before it's tracked). */
const starting = new Set<string>();

/** Starts a job and tracks it; a failure to start becomes the job's error card. */
async function start<K extends JobKind>(kind: K, input: JobInputs[K], meta: Pick<LiveJob, "sizeId" | "version" | "sceneIds"> = {}): Promise<string | null> {
  const demoId = (input as { demoId?: string }).demoId;
  const key = kind === "reimagine" || kind === "describe" ? null : [kind, demoId ?? input.projectId, meta.sizeId, meta.version].join(":");
  if (key && starting.has(key)) return null;
  if (key) starting.add(key);
  try {
    const { jobId } = await api.jobs.start(kind, input);
    track({ jobId, kind, projectId: input.projectId, demoId, startedAt: Date.now() }, meta);
    return jobId;
  } catch (e) {
    const message = `Replix couldn't start Claude Code: ${(e as Error)?.message ?? e}`;
    if (meta.sizeId || kind === "reimagine" || kind === "describe") toast(message);
    else if (demoId) st().failJob(demoId, kind, message);
    else if (kind === "analyze") for (const d of st().demos) if (d.projectId === input.projectId && d.phase === "understanding") st().failJob(d.id, kind, message);
    return null;
  } finally {
    if (key) starting.delete(key);
  }
}

/* ---------------- understanding ---------------- */

/** Starts (or restarts) "Reading your code" for the demo's project. */
export function startAnalysis(demoId: string): void {
  void analyze(demoId, false);
}

async function analyze(demoId: string, force: boolean) {
  await jobsReady;
  const d = demoOf(demoId);
  const p = projectOf(d);
  if (!d || !p || d.phase !== "understanding" || p.analysis) return;
  if (findJob((j) => j.kind === "analyze" && j.projectId === p.id)) return;
  // A failed or interrupted analysis waits for "Try again".
  if (!force && lastIsError(d)) return;
  await start("analyze", { projectId: p.id, folder: p.code.path ?? "", appUrl: p.appUrl });
}

/** "Try again" on an error card. */
export function retry(demoId: string, kind: JobKind, key?: string): void {
  const d = demoOf(demoId);
  if (!d) return;
  // The error card stays (without its button); progress shows in a fresh card.
  if (kind === "analyze") {
    st().addMessage(demoId, "ai", "", "activity");
    void analyze(demoId, true);
  }
  else if (kind === "plan") void plan(demoId);
  else if (kind === "chat") {
    const users = d.chat.filter((m) => m.role === "user");
    const last = users[users.length - 1];
    if (last) void chat(demoId, last.text, d.chat.indexOf(last));
  } else if (kind === "film" && key === "update") approveUpdate(demoId);
  else if (kind === "film") createVideo(demoId);
  else if (kind === "render") makeTeaser(demoId);
  else if (kind === "refresh") startRefresh(demoId);
}

/* ---------------- brief, chat ---------------- */

/** Brief → storyboard (plan job). */
export function submitBrief(demoId: string, prompt: string): void {
  st().submitBrief(demoId, prompt);
  void plan(demoId);
}

async function plan(demoId: string) {
  const d = demoOf(demoId);
  const p = projectOf(d);
  if (!d || !p?.analysis || d.phase !== "brief" || findJob((j) => j.demoId === demoId && j.kind === "plan")) return;
  // Notes the user wrote while Replix was still reading the code go to the planner with the brief.
  const notes = noted(d, NOTED_PLAN).map((i) => d.chat[i].text);
  const brief = notes.length ? { ...d.brief, prompt: `${d.brief.prompt}\n\nAlso keep in mind: ${notes.join(" / ")}` } : d.brief;
  await start("plan", { projectId: p.id, demoId, analysis: p.analysis, brief, settings: d.settings });
}

const canned = (demoId: string, text: string, reply: string) => {
  st().addMessage(demoId, "user", text);
  st().addMessage(demoId, "ai", reply);
};
const NOTED_PLAN = "Got it. I'll keep that in mind when I plan the video.";
const NOTED_LATER = "Noted. I'll apply that once this version is ready.";
/** Indexes of the user messages (from `from` on) answered with a "noted" reply: kept for later. */
const noted = (d: Demo, reply: string, from = 0) => d.chat.flatMap((m, i) => (i >= from && m.role === "user" && d.chat[i + 1]?.text === reply ? [i] : []));

/** After a render: what the user asked for while it was filming goes to Claude now, as one chat message. */
export function applyQueued(demoId: string): void {
  const d = demoOf(demoId);
  if (!d || d.phase !== "done") return;
  const queued = noted(d, NOTED_LATER, d.chat.map((m) => m.card).lastIndexOf("creating") + 1);
  if (queued.length) void chat(demoId, queued.map((i) => d.chat[i].text).join("\n"), queued[queued.length - 1]);
}

/** A message from the composer, routed by phase (login answer, brief, chat job…). */
export function sendChat(demoId: string, text: string): void {
  const d = demoOf(demoId);
  if (!d || !text.trim()) return;
  if (d.phase === "brief") return submitBrief(demoId, text);
  if (d.phase === "login") {
    if (/once|myself|me\b/i.test(text)) return st().chooseLogin(demoId, "once");
    const email = text.match(/\S+@\S+/)?.[0];
    if (email || /test|account|credential/i.test(text)) return st().chooseLogin(demoId, "test", email);
  }
  if (d.phase === "creating") return canned(demoId, text, NOTED_LATER);
  if (d.phase !== "storyboard" && d.phase !== "done") return canned(demoId, text, NOTED_PLAN);
  st().addMessage(demoId, "user", text);
  void chat(demoId, text, demoOf(demoId)!.chat.length - 1);
}

/** Runs the chat job for the user message at `at` (history = the turns before it). */
async function chat(demoId: string, message: string, at: number) {
  const d = demoOf(demoId);
  const p = projectOf(d);
  if (!d || !p?.analysis || findJob((j) => j.demoId === demoId && j.kind === "chat")) return;
  const history: ChatTurn[] = d.chat
    .slice(0, at)
    .filter((m) => (m.role === "user" || m.role === "ai") && m.text && m.card !== "error")
    .map((m) => ({ role: m.role as "user" | "ai", text: m.text }));
  await start("chat", { projectId: p.id, demoId, analysis: p.analysis, phase: d.phase, brief: d.brief, scenes: d.scenes, settings: d.settings, history, message }, { sceneIds: d.scenes.map((x) => x.id).join() });
}

/* ---------------- scenes ---------------- */

/** "Ask AI for another idea" on a timeline scene; resolves when applied. */
export async function reimagineScene(demoId: string, sceneId: string): Promise<void> {
  const d = demoOf(demoId);
  const p = projectOf(d);
  const index = d?.scenes.findIndex((s) => s.id === sceneId) ?? -1;
  if (!d || !p?.analysis || index < 0) return;
  const jobId = await start("reimagine", { projectId: p.id, demoId, analysis: p.analysis, scenes: d.scenes, index });
  if (!jobId) return;
  try {
    const { scene } = await waitFor<"reimagine">(jobId);
    st().applyIdea(demoId, sceneId, scene);
  } catch (e) {
    toast((e as Error).message);
  }
}

/** "Describe it" in Add a scene: plans one scene from a sentence (not inserted). */
export async function describeScene(demoId: string, at: number, text: string): Promise<Scene | null> {
  const d = demoOf(demoId);
  const p = projectOf(d);
  if (!d || !p?.analysis) return null;
  const jobId = await start("describe", { projectId: p.id, demoId, analysis: p.analysis, scenes: d.scenes, at, text });
  if (!jobId) return null;
  try {
    return makeScene((await waitFor<"describe">(jobId)).scene);
  } catch (e) {
    toast((e as Error).message);
    return null;
  }
}

/* ---------------- videos ---------------- */

function film(d: Demo, p: ProjectRecord, scenes: Scene[], settings: VideoSettings, basedOn: number | null) {
  if (!p.analysis) return;
  void start("film", {
    projectId: p.id,
    demoId: d.id,
    version: nextVersion(d),
    folder: p.code.path ?? "",
    analysis: p.analysis,
    login: p.login,
    brief: d.brief,
    scenes,
    settings,
    format: d.brief.format,
    basedOn,
  });
}

/** "Create demo video": renders the storyboard as the next version (film job). */
export function createVideo(demoId: string): void {
  const before = demoOf(demoId);
  if (!before || before.phase === "creating" || !before.scenes.length || findJob((j) => j.demoId === demoId && !j.sizeId && (j.kind === "film" || j.kind === "render"))) return;
  st().startCreating(demoId);
  const d = demoOf(demoId)!;
  const p = projectOf(d);
  if (p) film(d, p, d.scenes, d.settings, d.version ?? d.basedOn ?? null);
}

/** The demo folder a version's files are in: a duplicated demo/project points at the original's. */
const filesOf = (video?: string) => {
  const m = /[\\/]projects[\\/]([\w-]+)[\\/]demos[\\/]([\w-]+)[\\/]v\d+[\\/]out[\\/]/.exec(video ?? "");
  return m ? { fromProjectId: m[1], fromDemoId: m[2] } : {};
};

/** "Get other sizes": renders 9:16 / 1:1 of a version. Progress: useSizeJob(). */
export function renderSize(demoId: string, version: number, sizeId: "9x16" | "1x1"): void {
  const d = demoOf(demoId);
  const v = d?.versions.find((x) => x.number === version);
  if (!d || !v || findJob((j) => j.demoId === demoId && j.version === version && j.sizeId === sizeId)) return;
  void start("render", { projectId: d.projectId, demoId, fromVersion: version, ...filesOf(v.video), scenes: v.scenes, settings: v.settings, format: sizeId === "9x16" ? "9:16" : "1:1", sizeId }, { sizeId, version });
}

/** New "15s teaser" version from the one on screen (render job), then the ready state. */
export function makeTeaser(demoId: string): void {
  const d = demoOf(demoId);
  const v = d && onScreen(d);
  if (!d || !v || d.phase === "creating") return;
  // At most one scene per 5s (opening, closing, evenly spaced middles): 2–3s cuts can't carry a narration line.
  const keep = Math.max(2, Math.min(v.scenes.length, Math.floor(TEASER_S / 5)));
  const picked = v.scenes.filter((_, i) => keep >= v.scenes.length || [...Array(keep).keys()].some((k) => Math.round((k * (v.scenes.length - 1)) / (keep - 1)) === i));
  // First sentence only: a full line spoken over 5s gets sped up and cut.
  const short = picked.map((s) => ({ ...s, narration: /^.*?[.!?](?=\s|$)/.exec(s.narration.trim())?.[0] ?? s.narration }));
  const scenes = fitToSeconds(structuredClone(short), TEASER_S);
  const version = nextVersion(d);
  st().startRender(demoId, scenes, v.settings, { name: `${TEASER_S}s teaser` });
  void start("render", { projectId: d.projectId, demoId, fromVersion: v.number, ...filesOf(v.video), version, scenes, settings: v.settings, format: v.format ?? d.brief.format });
}

/* ---------------- keep it up to date ---------------- */

/** Tells the main process what to watch for the demo (its version on screen). */
export function syncWatch(demoId: string): void {
  const d = demoOf(demoId);
  const p = projectOf(d);
  if (!d || !p) return;
  const scenes = (d && onScreen(d)?.scenes) ?? d.scenes;
  const on = !!d.watch?.on && !!p.code.path;
  void api.watch
    .set({
      demoId,
      projectId: p.id,
      folder: p.code.path ?? "",
      on,
      sceneViews: scenes.map((s) => s.screen),
      views: (p.analysis?.views ?? []).map((v) => ({ id: v.id, sourceFiles: v.sourceFiles })),
    })
    .catch((e) => console.error("Watching the project folder failed", e));
}

/** "Keep it up to date" switch. */
export function setWatching(demoId: string, on: boolean): void {
  st().setWatch(demoId, { on });
  syncWatch(demoId);
}

/** Re-transcribes the view a code change affected (refresh job); the review dialog shows the result. */
export function startRefresh(demoId: string): void {
  const d = demoOf(demoId);
  const p = projectOf(d);
  const w = d?.watch;
  if (!d || !p?.analysis || !w?.viewId || findJob((j) => j.kind === "refresh" && j.projectId === p.id)) return;
  void start("refresh", { projectId: p.id, folder: p.code.path ?? "", analysis: p.analysis, viewIds: [w.viewId], changedFiles: w.changedFiles ?? [] });
}

/** Approve the reviewed code update: new version with the changed scene re-filmed. */
export function approveUpdate(demoId: string): void {
  const d = demoOf(demoId);
  const p = projectOf(d);
  const v = d && onScreen(d);
  const w = d?.watch as WatchState | undefined;
  if (!d || !p || !v || d.phase === "creating") return;
  if (w?.updatedView) st().replaceView(p.id, w.updatedView);
  const scenes = structuredClone(v.scenes);
  const i = w?.sceneIndex ?? 0;
  if (scenes[i]) scenes[i] = { ...scenes[i], updated: true };
  st().startRender(demoId, scenes, v.settings, { note: `Updated scene ${i + 1} and saved` });
  st().setWatch(demoId, { pending: false, changed: false });
  const next = demoOf(demoId)!;
  film(next, projectOf(next)!, scenes, v.settings, v.number);
  syncWatch(demoId);
}

/* ---------------- files ---------------- */

/** Save dialog for a version's mp4 (or one of its sizes); marks it downloaded. Resolves true when saved. */
export async function downloadVersion(demoId: string, version: number, sizeId?: "9x16" | "1x1"): Promise<boolean> {
  const d = demoOf(demoId);
  const p = projectOf(d);
  const v = d?.versions.find((x) => x.number === version);
  const from = sizeId ? v?.sizes?.[sizeId] : v?.video;
  if (!d || !p || !from) {
    toast("This video isn't ready yet.");
    return false;
  }
  const name = videoFileName(p.name, d.name, version).replace(/\.mp4$/, sizeId ? `-${sizeId}.mp4` : ".mp4");
  try {
    const saved = await api.files.save({ defaultName: name, from });
    if (saved && !sizeId) st().markDownloaded(demoId, version);
    return !!saved;
  } catch (e) {
    toast(`Couldn't save the video: ${(e as Error).message}`);
    return false;
  }
}

/** Save dialog for generated text (.srt subtitles, .txt transcript). */
export async function saveText(defaultName: string, text: string): Promise<boolean> {
  try {
    return !!(await api.files.save({ defaultName, text }));
  } catch (e) {
    toast(`Couldn't save the file: ${(e as Error).message}`);
    return false;
  }
}

/** Local share server link for a version. */
export async function shareLink(demoId: string, version: number): Promise<string> {
  return api.share.link({ demoId, version });
}

/* ---------------- attachments (music, voiceover, subtitles, logo) ---------------- */

/** What a dropped/picked file is for, or null when Replix can't use it. */
export function assetKindFor(file: Pick<File, "name" | "type">): AssetKind | null {
  if (file.type.startsWith("audio/")) return "music";
  if (/\.(srt|vtt)$/i.test(file.name)) return "subtitles";
  if (file.type.startsWith("image/")) return "logo";
  return null;
}

/** Small data URL: the logo survives a restart and works in the preview and the render. */
const dataUrl = (f: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });

/** A file prepared for a demo: imported into its assets folder (audio, subtitles) or read (logo). */
export type PreparedAsset = { kind: AssetKind; name: string; path: string };

export async function prepareAsset(demoId: string, file: File, kind: AssetKind): Promise<PreparedAsset> {
  if (kind === "logo") return { kind, name: file.name, path: await dataUrl(file) };
  const d = demoOf(demoId);
  if (!d) throw new Error("This demo doesn't exist anymore.");
  const { path, name } = await api.files.importAsset({ projectId: d.projectId, demoId, path: api.files.pathFor(file), kind });
  return { kind, name, path };
}

const added: Record<AssetKind, string> = { music: "music", voice: "voiceover", subtitles: "captions", logo: "logo" };

/** Uses a prepared asset in the demo's settings. Returns what changed, e.g. "Added your music: intro.mp3". */
export function applyAsset(demoId: string, a: PreparedAsset, asEvent = false): string {
  const label = `Added your ${added[a.kind]}: ${a.name}`;
  const patch: Partial<VideoSettings> =
    a.kind === "music"
      ? { music: "upload", musicFile: a.name, musicSrc: a.path }
      : a.kind === "voice"
        ? { voice: "upload", voiceFile: a.name, voiceSrc: a.path }
        : a.kind === "subtitles"
          ? { subtitlesFile: a.name, subtitlesSrc: a.path, captions: true }
          : { brand: "upload", logoFile: a.name, logoUrl: a.path };
  st().updateSettings(demoId, patch, asEvent ? label : undefined);
  return label;
}

/** Tools panel uploads: import, use, and note it in the chat as an event. */
export async function attachFile(demoId: string, file: File, kind: AssetKind): Promise<void> {
  try {
    applyAsset(demoId, await prepareAsset(demoId, file, kind), true);
  } catch (e) {
    toast(`Couldn't add ${file.name}: ${(e as Error).message}`);
  }
}
