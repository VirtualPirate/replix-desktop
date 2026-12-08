// Everything that starts or stops backend work (jobs) from the UI goes through here.
// Job events are applied to the store in lib/jobs.ts by runId, so a reload
// never loses a result.
import { create } from "zustand";
import { VERIFY_EMAIL_TO_DOWNLOAD, frameOf, runKind } from "@shared/options";
import type { Demo } from "@shared/types";
import { api } from "./api";
import { exportingNow, lastCard, pendingRun, useStore, videoFileName, type UserMessage } from "./store";
import { useToast } from "./toast";

/** Earlier prompts the agent gets with a new one. */
const HISTORY = 5;

const st = () => useStore.getState();
const demoOf = (id: string) => st().demos.find((d) => d.id === id);
/** "Error invoking remote method 'jobs:start': Error: Invalid option length" → "Invalid option length" */
export const reason = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Never while a run is in progress. Before v1 only with text; after it, with text or a yellow pill. Images go only with text (it says what they're for). */
export const canSend = (d: Demo, text: string, images = 0) => !pendingRun(d) && (!!text.trim() || (!images && d.versions.length > 0 && d.changed.length > 0));

export function send(demoId: string, text: string, images: string[] = []): void {
  const d = demoOf(demoId);
  if (!d || !canSend(d, text, images.length)) return;
  const m = st().addUserMessage(demoId, text.trim(), images);
  if (m) void run(demoId, m.id);
}

/** Try again: the failed message again (same text and options, the demo's current style) in a new run card. Only the latest error, never mid-run. */
export function retry(demoId: string, errorId: string): void {
  const d = demoOf(demoId);
  const error = d && lastCard(d);
  if (error?.id === errorId && error.role === "error") void run(demoId, error.message);
}

/** Stop: the demo's run in progress ends with the stopped card (lib/jobs.ts). Once per run; a failed stop says why. */
export async function stop(demoId: string): Promise<void> {
  const d = demoOf(demoId);
  const run = d && pendingRun(d);
  if (!run || st().stopping.includes(run.id)) return;
  st().setStopping(run.id, true);
  await api.jobs.cancel(run.id).catch((e) => stopFailed(run.id, e));
}

function stopFailed(runId: string, e: unknown) {
  st().setStopping(runId, false);
  useToast.getState().show(`Couldn't stop this: ${reason(e)}`);
}

/** A `make` job (the model's agent writes the next version) or a `render` job of the latest version: runKind. */
async function run(demoId: string, messageId: string) {
  const d = demoOf(demoId);
  const p = st().projects.find((x) => x.id === d?.projectId);
  const at = d?.chat.findIndex((m) => m.id === messageId) ?? -1;
  const m = d?.chat[at] as UserMessage | undefined;
  if (!d || !p || m?.role !== "user") return;
  const latest = d.versions.at(-1);
  const kind = runKind(!!latest, m.text, m.changed);
  const version = (latest?.number ?? 0) + 1;
  const runId = st().startRun(demoId, kind, version, m.id);
  // Try again on a message sent before frames: the demo's frame (a migrated demo's is the bar its pages have).
  const base = { projectId: p.id, demoId, runId, version, options: { ...m.options, frame: m.options.frame ?? frameOf(d.options, d.style) } };
  try {
    if (kind === "render" && latest) await api.jobs.start("render", { ...base, previous: latest.html });
    else {
      const history = d.chat.slice(0, at).flatMap((x) => (x.role === "user" && x.text ? [x.text] : [])).slice(-HISTORY);
      await api.jobs.start("make", { ...base, folder: p.folder, model: d.model, effort: d.effort, style: d.style, prompt: m.text, history, images: m.images ?? [], previous: latest?.html ?? null, changed: m.changed });
    }
    // A Stop clicked while the job was starting found no job to cancel; it's registered now.
    if (st().stopping.includes(runId)) void api.jobs.cancel(runId).catch((e) => stopFailed(runId, e));
  } catch (e) {
    st().failRun(demoId, runId, `Replix couldn't start this: ${reason(e)}`);
  }
}

/** The verify-email dialog (components/workspace/verify-email.tsx), open for `demoId`'s Export… (`onVerified`: the save
 *  it held back) or from Settings › Account (`change`: Change email). `email`: the last one typed (memory only).
 *  `verified`: this computer's verified email (api.verify.status, asked once). */
export const useVerify = create<{ open: { demoId: string; onVerified: () => void } | { change: boolean } | null; email: string; verified?: string | null }>(() => ({
  open: null,
  email: "",
}));

/** With VERIFY_EMAIL_TO_DOWNLOAD and no verified email: false, and the verify dialog, which runs `onVerified` once it is. */
async function mayDownload(demoId: string, onVerified: () => void): Promise<boolean> {
  if (!VERIFY_EMAIL_TO_DOWNLOAD) return true;
  if (useVerify.getState().verified === undefined) useVerify.setState({ verified: await api.verify.status() });
  if (useVerify.getState().verified) return true;
  useVerify.setState({ open: { demoId, onVerified } });
  return false;
}

/** Export… › HD: save dialog for the latest version's mp4, after the verify dialog if it's needed. */
export async function download(demoId: string): Promise<void> {
  const d = demoOf(demoId);
  const p = st().projects.find((x) => x.id === d?.projectId);
  const v = d?.versions.at(-1);
  if (!d || !p || !v) return;
  try {
    if (!(await mayDownload(demoId, () => void download(demoId)))) return;
    await api.files.save({ defaultName: videoFileName(p.name, d.name, v.number), from: v.video });
  } catch (e) {
    useToast.getState().show(`Couldn't save the video: ${reason(e)}`);
  }
}

/** "acme-launch-video-v2-4k.mp4" */
const fourKName = (demoId: string, version: number) => {
  const d = demoOf(demoId);
  const p = st().projects.find((x) => x.id === d?.projectId);
  return d && p ? videoFileName(p.name, d.name, version).replace(/\.mp4$/, "-4k.mp4") : null;
};

/** Export… › 4K of the latest version when an earlier export made it (`from`, its v<N>/4k/video.mp4): saved like HD. */
export async function saveReady4k(demoId: string, from: string): Promise<void> {
  const v = demoOf(demoId)?.versions.at(-1);
  const defaultName = v && fourKName(demoId, v.number);
  if (!defaultName) return;
  try {
    if (!(await mayDownload(demoId, () => void saveReady4k(demoId, from)))) return;
    await api.files.save({ defaultName, from });
  } catch (e) {
    useToast.getState().show(`Couldn't save the video: ${reason(e)}`);
  }
}

/** Export… › 4K (and Try again on an export card): the save dialog first, then an export card at the end of the chat
 *  while the job renders the version at twice its size (once per version) and copies it there. Not a run: Send stays on. */
export async function export4k(demoId: string, version: number): Promise<void> {
  const d = demoOf(demoId);
  const v = d?.versions.find((x) => x.number === version);
  const defaultName = v && fourKName(demoId, version);
  // Once per version at a time: not while an export of it runs (the dialog's 4K is off then too).
  if (!d || !v || !defaultName || exportingNow(d, version)) return;
  let to: string | null;
  try {
    if (!(await mayDownload(demoId, () => void export4k(demoId, version)))) return;
    to = await api.files.pickSave({ defaultName });
  } catch (e) {
    return useToast.getState().show(`Couldn't save the video: ${reason(e)}`);
  }
  // The demo may have gone while the dialog was open.
  if (!to || !demoOf(demoId)) return;
  const runId = st().startExport(demoId, version);
  try {
    await api.jobs.start("export", { projectId: d.projectId, demoId, runId, version, options: v.options, html: v.html, to });
    // A Stop clicked while the job was starting found no job to cancel; it's registered now.
    if (st().stopping.includes(runId)) void api.jobs.cancel(runId).catch((e) => stopFailed(runId, e));
  } catch (e) {
    st().endExport(demoId, runId, { status: "error", text: `Replix couldn't start this: ${reason(e)}` });
  }
}

/** Stop on a running export card: it ends stopped (lib/jobs.ts). Once per export; a failed stop says why. */
export async function stopExport(demoId: string, runId: string): Promise<void> {
  const card = demoOf(demoId)?.chat.find((m) => m.id === runId);
  if (card?.role !== "export" || card.status !== "running" || st().stopping.includes(runId)) return;
  st().setStopping(runId, true);
  await api.jobs.cancel(runId).catch((e) => stopFailed(runId, e));
}

/* ---------------- user styles ---------------- */

const runId = () => Math.random().toString(36).slice(2, 10);

/** Make style: copies the video into Replix (styles.create, which throws the reason a field shows: too long, too
 *  short, unreadable), then starts pass 1. `error`: why the pass didn't start (the style is listed, failed). */
export async function makeStyle(input: Parameters<typeof api.styles.create>[0]): Promise<{ id: string; error: string | null }> {
  let style;
  try {
    style = await api.styles.create(input);
  } catch (e) {
    throw new Error(reason(e));
  }
  st().putStyle(style);
  return { id: style.id, error: await runStyle(style.id, 1, "") };
}

/** A pass of a user style: the next one (What's off?), or the same again with the same prompt (Try again). Resolves
 *  with why it couldn't start, or null; its events then update the row (lib/jobs.ts). */
export async function runStyle(id: string, pass: number, prompt: string): Promise<string | null> {
  try {
    await api.jobs.start("style", { styleId: id, runId: runId(), pass, prompt });
  } catch (e) {
    return reason(e);
  }
  // Main marked the row making when the job started.
  await st().loadStyles();
  return null;
}

/** Stop on a style being made: it ends stopped (lib/jobs.ts). Once per run; a failed stop says why. */
export async function stopStyle(id: string): Promise<void> {
  const run = st().userStyles.find((s) => s.id === id)?.run;
  if (run?.state !== "making" || st().stopping.includes(run.runId)) return;
  st().setStopping(run.runId, true);
  await api.jobs.cancel(run.runId).catch((e) => stopFailed(run.runId, e));
}
