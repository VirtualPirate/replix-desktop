// Live (not persisted) state of running backend jobs, fed by api.jobs.onEvent,
// and the bridge that applies finished jobs to the store. Results are applied
// by kind + demoId/projectId (never through closures), so navigating away or
// reloading the window never loses one; the only exceptions are reimagine and
// describe, whose callers await them (see `waitFor`).
import { create } from "zustand";
import type { JobInfo, JobEvent, JobResults, WatchChange } from "@shared/ipc";
import type { Demo, JobKind, LogLine, ProductView } from "@shared/types";
import { api } from "./api";
import { useStore, versionLabel } from "./store";
import { useToast } from "./toast";
import * as orchestrator from "./orchestrator";

export type LiveJob = {
  jobId: string;
  kind: JobKind;
  projectId: string;
  demoId?: string;
  startedAt: number;
  log: LogLine[];
  /** 0–1 for film/render. */
  pct: number;
  /** Film/render: scene being filmed and how many are done. */
  filming: number;
  filmed: number;
  /** Analyze: views snapshotted so far; counts. */
  views: ProductView[];
  counts: { screens: number; features: number; workflows: number } | null;
  /** Chat: reply streamed so far. */
  text: string;
  /** Render jobs for "other sizes". */
  sizeId?: "9x16" | "1x1";
  version?: number;
  /** Chat: the scene ids the job was asked about (its ops use indexes into them). */
  sceneIds?: string;
};

type JobsState = { jobs: Record<string, LiveJob> };

export const useJobs = create<JobsState>()(() => ({ jobs: {} }));

/** The running job of a demo (not counting size renders), if any. */
export const useDemoJob = (demoId: string | undefined, kind?: JobKind) =>
  useJobs((s) => Object.values(s.jobs).find((j) => j.demoId === demoId && !j.sizeId && (!kind || j.kind === kind)));

/** The running analysis of a project, if any. */
export const useAnalysisJob = (projectId: string | undefined) =>
  useJobs((s) => Object.values(s.jobs).find((j) => j.projectId === projectId && j.kind === "analyze"));

/** A running "other size" render. */
export const useSizeJob = (demoId: string, version: number | null, sizeId: "9x16" | "1x1") =>
  useJobs((s) => Object.values(s.jobs).find((j) => j.demoId === demoId && j.version === version && j.sizeId === sizeId));

/** Non-hook lookup: a running job matching `test`. */
export const findJob = (test: (j: LiveJob) => boolean) => Object.values(useJobs.getState().jobs).find(test);

/* ---------------- live state ---------------- */

const finished = new Set<string>();

function upsert(info: JobInfo, change: (prev: LiveJob) => Partial<LiveJob>) {
  if (finished.has(info.jobId)) return;
  useJobs.setState((s) => {
    const prev: LiveJob = s.jobs[info.jobId] ?? {
      jobId: info.jobId,
      kind: info.kind,
      projectId: info.projectId,
      demoId: info.demoId,
      startedAt: info.startedAt,
      ...(info.sizeId ? { sizeId: info.sizeId } : {}),
      ...(info.version !== undefined ? { version: info.version } : {}),
      log: [],
      pct: 0,
      filming: 0,
      filmed: 0,
      views: [],
      counts: null,
      text: "",
    };
    return { jobs: { ...s.jobs, [info.jobId]: { ...prev, ...change(prev) } } };
  });
}

/** Registers a job the UI just started (before or after its first event). */
export function track(info: JobInfo, meta: Pick<LiveJob, "sizeId" | "version" | "sceneIds"> = {}) {
  upsert(info, () => meta);
}

function settle(jobId: string): LiveJob | undefined {
  finished.add(jobId);
  const job = useJobs.getState().jobs[jobId];
  useJobs.setState((s) => {
    const { [jobId]: _gone, ...rest } = s.jobs;
    return { jobs: rest };
  });
  return job;
}

/* ---------------- awaited results (reimagine, describe) ---------------- */

const waiters = new Map<string, { resolve: (r: unknown) => void; reject: (e: Error) => void }>();

/** Resolves with the job's result, rejects with its error message. */
export function waitFor<K extends JobKind>(jobId: string): Promise<JobResults[K]> {
  return new Promise((resolve, reject) => waiters.set(jobId, { resolve: resolve as (r: unknown) => void, reject }));
}

/* ---------------- applying results ---------------- */

const s = () => useStore.getState();
const demo = (id: string | undefined) => (id ? s().demos.find((d) => d.id === id) : undefined);
const sizeOf = (video: string) => /video-(9x16|1x1)\.mp4$/.exec(video)?.[1] as "9x16" | "1x1" | undefined;
const versionOf = (video: string) => Number(/[\\/]v(\d+)[\\/]out[\\/]/.exec(video)?.[1]) || undefined;

function saved(demoId: string, before: Demo | undefined) {
  const d = demo(demoId);
  const v = d?.versions.find((x) => x.number === d.version);
  // Renders that go straight to the ready state (update, teaser) name the version in full.
  if (v && d?.version !== before?.version) useToast.getState().show(before?.afterCreate ? `Saved as ${versionLabel(v)}` : `Saved as v${v.number}`);
}

function done(e: Extract<JobEvent, { type: "done" }>, job: LiveJob | undefined) {
  const id = e.demoId ?? "";
  switch (e.kind) {
    case "analyze":
      return s().completeAnalysis(e.projectId, e.result as JobResults["analyze"], job?.log ?? []);
    case "plan":
      return s().setStoryboard(id, (e.result as JobResults["plan"]).scenes);
    case "chat": {
      const r = e.result as JobResults["chat"];
      const d = demo(id);
      // The ops point at scenes by index: if the storyboard changed meanwhile (or a render started), don't apply them blindly.
      const edits = r.ops.some((o) => o.op !== "createVideo");
      const stale = edits && !!d && (d.phase === "creating" || (!!job?.sceneIds && job.sceneIds !== d.scenes.map((x) => x.id).join()));
      if (!stale) s().applyOps(id, r.ops);
      // Same id as the streamed reply, so the chat doesn't flash.
      s().addMessage(id, "ai", stale ? `${r.reply}\n\nThe storyboard changed while I was answering, so I didn't apply this. Ask me again if you still want it.` : r.reply, undefined, e.jobId);
      if (stale) return;
      if (r.ops.some((o) => o.op === "createVideo")) orchestrator.createVideo(id);
      return;
    }
    case "film": {
      const before = demo(id);
      s().finishCreating(id, e.result as JobResults["film"]);
      saved(id, before);
      return orchestrator.applyQueued(id);
    }
    case "render": {
      const r = e.result as JobResults["render"];
      const sizeId = job?.sizeId ?? sizeOf(r.video);
      if (sizeId) {
        const version = job?.version ?? versionOf(r.video);
        if (version) s().setVersionSize(id, version, sizeId, r.video);
        return;
      }
      const before = demo(id);
      s().finishCreating(id, r);
      saved(id, before);
      return orchestrator.applyQueued(id);
    }
    case "refresh": {
      // By project (refresh has no demo): every demo waiting on one of these views.
      for (const view of (e.result as JobResults["refresh"]).views)
        for (const d of s().demos)
          if (d.projectId === e.projectId && d.watch?.changed && d.watch.viewId === view.id) s().setWatch(d.id, { updatedImage: view.image, updatedView: view });
      return;
    }
  }
}

function failed(e: JobInfo, message: string, job: LiveJob | undefined) {
  if (e.kind === "analyze") {
    for (const d of s().demos) if (d.projectId === e.projectId && d.phase === "understanding") s().failJob(d.id, "analyze", message);
    return;
  }
  if (e.kind === "refresh") {
    for (const d of s().demos) if (d.projectId === e.projectId && d.watch?.changed && !d.watch.updatedImage) s().failJob(d.id, "refresh", message);
    return;
  }
  if (e.kind === "render" && job?.sizeId) return useToast.getState().show(`Couldn't make the ${job.sizeId === "9x16" ? "9:16" : "1:1"} size. ${message}`);
  if (e.demoId) s().failJob(e.demoId, e.kind, message);
}

function onEvent(e: JobEvent) {
  switch (e.type) {
    case "log":
      return upsert(e, () => ({ log: e.lines }));
    case "view":
      return upsert(e, (p) => ({ views: [...p.views.filter((v) => v.id !== e.view.id), e.view] }));
    case "counts":
      return upsert(e, () => ({ counts: { screens: e.screens, features: e.features, workflows: e.workflows } }));
    case "progress":
      return upsert(e, (p) => ({ pct: e.pct, filming: e.filming ?? p.filming, filmed: e.filmed ?? p.filmed }));
    case "text":
      return upsert(e, (p) => ({ text: p.text + e.delta }));
  }
  if (finished.has(e.jobId)) return;
  const job = settle(e.jobId);
  const waiter = waiters.get(e.jobId);
  waiters.delete(e.jobId);
  const message = e.type === "error" ? e.message : "This was stopped before it finished.";
  if (waiter) return e.type === "done" ? waiter.resolve(e.result) : waiter.reject(new Error(message));
  if (e.type === "done") done(e, job);
  else failed(e, message, job);
}

function onWatch(c: WatchChange) {
  if ("checkedAt" in c) return s().setWatch(c.demoId, { checkedAt: c.checkedAt });
  if (s().codeChanged(c.demoId, c)) orchestrator.startRefresh(c.demoId);
}

/* ---------------- startup ---------------- */

let markReady: () => void = () => {};
/** Resolves once running jobs are known (so nothing is started twice or flagged as interrupted by mistake). */
export const jobsReady = new Promise<void>((r) => (markReady = r));

const lastMessage = (d: Demo) => [...d.chat].reverse().find((m) => m.role !== "event");

/**
 * Starts the bridge once, after the database is loaded. Jobs don't survive
 * quitting the app: a demo left mid-job gets an error card with "Try again".
 */
export async function startJobsBridge() {
  // The browser dev stub has no backend.
  if (!api.jobs) return markReady();
  api.jobs.onEvent(onEvent);
  api.watch.onChange(onWatch);
  const running = await api.jobs.list().catch(() => []);
  for (const j of running) track(j);
  const busy = (test: (j: JobInfo) => boolean) => running.some(test);
  const st = s();
  for (const d of st.demos) {
    const project = st.projects.find((p) => p.id === d.projectId);
    const last = lastMessage(d);
    if (!project || last?.card === "error") continue;
    const mine = (kind: JobKind) => busy((j) => j.demoId === d.id && j.kind === kind);
    if (d.phase === "understanding" && !project.analysis && !busy((j) => j.projectId === project.id && j.kind === "analyze"))
      st.failJob(d.id, "analyze", "Reading your code was interrupted.");
    else if (d.phase === "creating" && !mine("film") && !mine("render")) st.failJob(d.id, d.afterCreate?.name ? "render" : "film", "Creating your video was interrupted.");
    else if (d.phase === "brief" && last?.role === "user" && !mine("plan")) st.failJob(d.id, "plan", "Planning your scenes was interrupted.");
    else if ((d.phase === "storyboard" || d.phase === "done") && last?.role === "user" && !mine("chat")) st.failJob(d.id, "chat", "I didn't get to answer that.");
  }
  markReady();
  // The watch follows the version on screen (its scenes' views): re-sync whenever that version changes.
  useStore.subscribe((now, prev) => {
    for (const d of now.demos) {
      if (!d.watch?.on) continue;
      const before = prev.demos.find((x) => x.id === d.id);
      if (before && before.version !== d.version) orchestrator.syncWatch(d.id);
    }
  });
  // Watching lives in the main process: start it again for demos that had it on.
  for (const d of s().demos) {
    if (!d.watch?.on) continue;
    orchestrator.syncWatch(d.id);
    if (d.watch.pending && !d.watch.updatedImage && !busy((j) => j.projectId === d.projectId && j.kind === "refresh")) orchestrator.startRefresh(d.id);
  }
}
