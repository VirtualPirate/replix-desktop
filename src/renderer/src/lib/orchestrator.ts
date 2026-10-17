// Everything that starts or stops backend work (jobs) from the UI goes through here.
// Job events are applied to the store in lib/jobs.ts by runId, so a reload
// never loses a result.
import { EFFORTS, MODELS } from "@shared/options";
import type { Demo } from "@shared/types";
import { api } from "./api";
import { lastCard, pendingRun, useStore, videoFileName, type UserMessage } from "./store";
import { useToast } from "./toast";

/** Earlier prompts Claude gets with a new one. */
const HISTORY = 5;

const st = () => useStore.getState();
const demoOf = (id: string) => st().demos.find((d) => d.id === id);
/** "Error invoking remote method 'jobs:start': Error: Invalid option length" → "Invalid option length" */
const reason = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Never while a run is in progress. Before v1 only with text; after it, with text or a yellow pill. */
export const canSend = (d: Demo, text: string) => {
  const renderOnly = d.versions.length > 0 && !text.trim() && d.changed.length > 0 && !d.changed.includes("length");
  const model = d.agent === "codex" ? st().codexModels.find((m) => m.id === d.model) : MODELS.find((m) => m.id === d.model);
  const efforts = d.agent === "codex" ? st().codexModels.find((m) => m.id === d.model)?.efforts : EFFORTS;
  const ready = d.agent !== "codex" || st().modelStatus === "ready";
  return !pendingRun(d) && (!!text.trim() || renderOnly || d.versions.length > 0 && d.changed.length > 0) && (renderOnly || ready && !!model && !!efforts?.some((e) => e.id === d.effort));
};

export function send(demoId: string, text: string): void {
  const d = demoOf(demoId);
  if (!d || !canSend(d, text)) return;
  const m = st().addUserMessage(demoId, text.trim());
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

/** Text, a yellow Length or no version yet: Claude makes the next version. Otherwise the latest is rendered again with the new options. */
async function run(demoId: string, messageId: string) {
  const d = demoOf(demoId);
  const p = st().projects.find((x) => x.id === d?.projectId);
  const at = d?.chat.findIndex((m) => m.id === messageId) ?? -1;
  const m = d?.chat[at] as UserMessage | undefined;
  if (!d || !p || m?.role !== "user") return;
  const latest = d.versions.at(-1);
  const kind = latest && !m.text && !m.changed.includes("length") ? "render" : "make";
  const version = (latest?.number ?? 0) + 1;
  const runId = st().startRun(demoId, kind, version, m.id);
  const base = { projectId: p.id, demoId, runId, version, options: m.options };
  try {
    if (kind === "render" && latest) await api.jobs.start("render", { ...base, previous: latest.html });
    else {
      const history = d.chat.slice(0, at).flatMap((x) => (x.role === "user" && x.text ? [x.text] : [])).slice(-HISTORY);
      await api.jobs.start("make", { ...base, folder: p.folder, agent: d.agent, model: d.model, effort: d.effort, style: d.style, prompt: m.text, history, previous: latest?.html ?? null, changed: m.changed });
    }
    // A Stop clicked while the job was starting found no job to cancel; it's registered now.
    if (st().stopping.includes(runId)) void api.jobs.cancel(runId).catch((e) => stopFailed(runId, e));
  } catch (e) {
    st().failRun(demoId, runId, `Replix couldn't start this: ${reason(e)}`);
  }
}

/** Save dialog for the latest version's mp4. */
export async function download(demoId: string): Promise<void> {
  const d = demoOf(demoId);
  const p = st().projects.find((x) => x.id === d?.projectId);
  const v = d?.versions.at(-1);
  if (!d || !p || !v) return;
  try {
    await api.files.save({ defaultName: videoFileName(p.name, d.name, v.number), from: v.video });
  } catch (e) {
    useToast.getState().show(`Couldn't save the video: ${reason(e)}`);
  }
}
