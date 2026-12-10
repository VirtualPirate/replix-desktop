// Applies backend job events (api.jobs.onEvent) to the store by demoId + runId,
// never through closures, so leaving the page or reloading the window never
// loses a result. Steps update the run card; done adds the version; an error
// adds the error card, a stop the stopped card. An export's events update its
// export card (exported: saved, and the Video saved dialog). A style job's update its row in
// userStyles (its demoId is the style's id); while one runs and the style browser
// is closed, a sticky toast says so, and its end is a toast with Show.
import type { JobEvent } from "@shared/ipc";
import type { UserStyleId } from "@shared/types";
import { api } from "./api";
import { useSaved } from "./orchestrator";
import { interrupted, minutesLeft, pendingRun, useStore } from "./store";
import { useToast } from "./toast";

const st = () => useStore.getState();

// The store ignores events for a run that isn't the demo's pending one, and for an export card that isn't running.
function onEvent(e: JobEvent) {
  if (e.kind === "export") return onExport(e);
  if (e.kind === "style") return onStyle(e);
  if (e.type === "steps") st().setSteps(e.demoId, e.runId, e.steps);
  else if (e.type === "done") st().finishRun(e.demoId, e.runId, e.result);
  else if (e.type === "stopped") st().stopRun(e.demoId, e.runId);
  else if (e.type === "error") st().failRun(e.demoId, e.runId, e.message);
}

function onExport(e: JobEvent) {
  if (e.type === "steps") st().setExportSteps(e.demoId, e.runId, e.steps);
  else if (e.type === "exported") {
    st().endExport(e.demoId, e.runId, { status: "saved", path: e.path });
    const d = st().demos.find((x) => x.id === e.demoId);
    if (d) useSaved.setState({ open: { demoId: e.demoId, version: e.version, path: e.path, fourK: true } });
  } else if (e.type === "stopped") st().endExport(e.demoId, e.runId, { status: "stopped" });
  else if (e.type === "error") st().endExport(e.demoId, e.runId, { status: "error", text: e.message });
}

/** Main saved the row before it sent the event: this mirrors it. */
function onStyle(e: JobEvent) {
  const id = e.demoId as UserStyleId;
  if (e.type === "steps") return st().setStyleRun(id, e.runId, { steps: e.steps });
  const name = st().userStyles.find((s) => s.id === id)?.label ?? "";
  if (e.type === "styled") st().putStyle(e.style);
  else if (e.type === "error") st().setStyleRun(id, e.runId, { state: "failed", error: e.message });
  else if (e.type === "stopped") st().setStyleRun(id, e.runId, { state: "stopped" });
  st().setStopping(e.runId, false);
  // The browser shows the end itself; a stop needs no toast.
  if (st().styleBrowser || !name || e.type === "stopped") return;
  const show = { label: "Show", onClick: () => showStyle(id) };
  if (e.type === "styled") useToast.getState().show(`Style ready: ${e.style.label}`, show);
  else if (e.type === "error") useToast.getState().show(`Couldn’t make “${name}”`, show);
}

/** Opens the style browser on Yours with style `id` selected; for the open demo only while its style can change. */
export function showStyle(id: UserStyleId) {
  const demoId = location.hash.match(/^#\/p\/[^/]+\/d\/([^/?]+)/)?.[1];
  const d = st().demos.find((x) => x.id === demoId);
  st().openStyleBrowser({ demoId: d && !d.versions.length && !pendingRun(d) ? d.id : null, row: "Yours", selected: id });
}

/** While a style is being made and the browser is closed: a sticky toast with its minutes left (the newest run's).
 *  Another toast replaces it for a while; it comes back once that one has gone. */
function styleToast() {
  const making = st()
    .userStyles.filter((s) => !s.removed && s.run?.state === "making")
    .sort((a, b) => b.run!.startedAt - a.run!.startedAt)[0];
  const t = useToast.getState();
  if (!making || st().styleBrowser) {
    if (t.sticky) t.hide();
    return;
  }
  if (t.message && !t.sticky) return;
  const message = `Making “${making.label}” · about ${minutesLeft(making.run!)} min`;
  if (t.message !== message) t.show(message, { label: "Show", onClick: () => showStyle(making.id) }, { sticky: true });
}

/**
 * Starts the bridge once, after the database is loaded. Jobs don't survive
 * quitting the app: a run card left without its job becomes an error card,
 * a running export card its error (main does the same for a style's run).
 */
export async function startJobsBridge() {
  // The browser dev stub has no backend.
  if (!api.jobs) return;
  api.jobs.onEvent(onEvent);
  useStore.subscribe(styleToast);
  useToast.subscribe(styleToast);
  // The minutes left change on their own.
  window.setInterval(styleToast, 15_000);
  // Runs and exports that were in progress at launch; a Send or an export from now on isn't one of them.
  const open = st().demos.flatMap((d) => {
    const run = pendingRun(d);
    return run ? [{ demoId: d.id, run }] : [];
  });
  const exports = st().demos.flatMap((d) => d.chat.flatMap((m) => (m.role === "export" && m.status === "running" ? [{ demoId: d.id, m }] : [])));
  const live = new Set((await api.jobs.list().catch(() => [])).map((j) => j.runId));
  for (const { demoId, run } of open)
    if (!live.has(run.id)) st().failRun(demoId, run.id, interrupted(run));
  for (const { demoId, m } of exports)
    if (!live.has(m.id)) st().endExport(demoId, m.id, { status: "error", text: interrupted({ kind: "export", version: m.version }) });
  styleToast();
}
