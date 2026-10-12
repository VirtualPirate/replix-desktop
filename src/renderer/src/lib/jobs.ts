// Applies backend job events (api.jobs.onEvent) to the store by demoId + runId,
// never through closures, so leaving the page or reloading the window never
// loses a result. Steps update the run card; done adds the version; an error
// (or a stop) adds the error card.
import type { JobEvent } from "@shared/ipc";
import { api } from "./api";
import { pendingRun, useStore } from "./store";

const st = () => useStore.getState();
const finished = new Set<string>();

function onEvent(e: JobEvent) {
  if (finished.has(e.jobId)) return;
  if (e.type === "steps") return st().setSteps(e.demoId, e.runId, e.steps);
  finished.add(e.jobId);
  if (e.type === "done") st().finishRun(e.demoId, e.runId, e.result);
  else st().failRun(e.demoId, e.runId, e.type === "error" ? e.message : "This was stopped before it finished.");
}

/**
 * Starts the bridge once, after the database is loaded. Jobs don't survive
 * quitting the app: a run card left without its job becomes an error card.
 */
export async function startJobsBridge() {
  // The browser dev stub has no backend.
  if (!api.jobs) return;
  api.jobs.onEvent(onEvent);
  // Runs that were in progress at launch; a Send from now on isn't one of them.
  const open = st().demos.flatMap((d) => {
    const run = pendingRun(d);
    return run ? [{ demoId: d.id, run }] : [];
  });
  const live = new Set((await api.jobs.list().catch(() => [])).map((j) => j.runId));
  for (const { demoId, run } of open)
    if (!live.has(run.id)) st().failRun(demoId, run.id, `${run.kind === "make" ? "Making" : "Rendering"} v${run.version} was interrupted.`);
}
