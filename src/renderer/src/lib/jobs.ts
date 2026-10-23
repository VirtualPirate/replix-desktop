// Applies backend job events (api.jobs.onEvent) to the store by demoId + runId,
// never through closures, so leaving the page or reloading the window never
// loses a result. Steps update the run card; done adds the version; an error
// adds the error card, a stop the stopped card. An export's events update its
// export card (exported: saved, and a toast).
import type { JobEvent } from "@shared/ipc";
import { api } from "./api";
import { interrupted, pendingRun, useStore } from "./store";
import { useToast } from "./toast";

const st = () => useStore.getState();

// The store ignores events for a run that isn't the demo's pending one, and for an export card that isn't running.
function onEvent(e: JobEvent) {
  if (e.kind === "export") return onExport(e);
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
    if (d) useToast.getState().show(`Saved ${d.name} v${e.version} in 4K.`, { label: "Show", onClick: () => void api.files.reveal(e.path) });
  } else if (e.type === "stopped") st().endExport(e.demoId, e.runId, { status: "stopped" });
  else if (e.type === "error") st().endExport(e.demoId, e.runId, { status: "error", text: e.message });
}

/**
 * Starts the bridge once, after the database is loaded. Jobs don't survive
 * quitting the app: a run card left without its job becomes an error card,
 * a running export card its error.
 */
export async function startJobsBridge() {
  // The browser dev stub has no backend.
  if (!api.jobs) return;
  api.jobs.onEvent(onEvent);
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
}
