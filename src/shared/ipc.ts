// The IPC contract between the renderer (UI) and the main process (backend).
// The preload script exposes `window.replix: ReplixApi`; every async method
// is `ipcRenderer.invoke("<namespace>:<method>", input)` and is handled in
// src/main/ipc. Events flow main → renderer on the channels in `Events`.
import type { Cli, Demo, JobKind, Model, OptionKey, Options, Project, Step } from "./types";

/* ---------------- app, db, files ---------------- */

export type AppInfo = {
  version: string;
  platform: NodeJS.Platform;
  userDataDir: string;
  /** Started by the end-to-end tests (REPLIX_E2E=1). */
  e2e: boolean;
};

export type Settings = { cli: Cli | null; /** The model new demos start with (the last one picked). */ model: Model | null };

export type DbSnapshot = { projects: Project[]; demos: Demo[]; settings: Settings };

/** Whole rows: the renderer sends every project/demo whose object changed. */
export type DbChanges = {
  projects?: { upsert?: Project[]; remove?: string[] };
  demos?: { upsert?: Demo[]; remove?: string[] };
  settings?: Partial<Settings>;
};

export type FolderInfo = { path: string; name: string; fileCount: number };

/* ---------------- jobs ---------------- */

type JobBase = {
  projectId: string;
  demoId: string;
  /** The run card (ChatMessage id) the job's events update. */
  runId: string;
  /** The version this job writes: demos/<demoId>/v<version>/. */
  version: number;
  options: Options;
};

/** Claude Code writes index.html (fresh process, the skill), then it's rendered. */
export type MakeInput = JobBase & {
  /** The project's code folder (read-only). */
  folder: string;
  model: Model;
  /** Empty when only Length changed. */
  prompt: string;
  /** Earlier prompts of this demo, oldest first, at most 5. */
  history: string[];
  /** The latest version's index.html, or null for v1. */
  previous: string | null;
  changed: OptionKey[];
};

/** No Claude: the latest index.html rendered again with new options. */
export type RenderInput = JobBase & { previous: string };

export type JobInputs = { make: MakeInput; render: RenderInput };

export type RenderResult = { html: string; video: string; thumb: string; frame: string; duration: number; caption: string | null };

export type JobInfo = { jobId: string; kind: JobKind; projectId: string; demoId: string; runId: string; version: number; startedAt: number };

export type JobEvent = JobInfo &
  (
    | { type: "steps"; steps: Step[] } // the full list, replaces the previous one
    | { type: "done"; result: RenderResult }
    | { type: "error"; message: string }
    | { type: "cancelled" }
  );

/* ---------------- the API ---------------- */

export interface ReplixApi {
  app: { info(): Promise<AppInfo> };
  cli: { detect(): Promise<Cli | null> };
  db: { load(): Promise<DbSnapshot>; save(changes: DbChanges): Promise<void> };
  files: {
    /** Native folder picker (REPLIX_PICK_FOLDER answers it in tests). */
    pickFolder(): Promise<FolderInfo | null>;
    statFolder(path: string): Promise<FolderInfo | null>;
    /** Absolute path of a dropped File (webUtils, synchronous). */
    pathFor(file: File): string;
    /** Save dialog (REPLIX_SAVE_DIR answers it in tests) that copies `from`. Returns the saved path. */
    save(input: { defaultName: string; from: string }): Promise<string | null>;
    reveal(path: string): Promise<void>;
    /** URL the renderer can use in <img>/<video> for a local file (rx-file:// protocol, synchronous). */
    url(path: string): string;
  };
  jobs: {
    start<K extends JobKind>(kind: K, input: JobInputs[K]): Promise<{ jobId: string }>;
    cancel(jobId: string): Promise<void>;
    list(): Promise<JobInfo[]>;
    onEvent(cb: (e: JobEvent) => void): () => void;
  };
  shell: { openExternal(url: string): Promise<void> };
}

/** Main → renderer event channels. */
export const Events = { job: "jobs:event" } as const;

declare global {
  interface Window {
    replix: ReplixApi;
  }
}
