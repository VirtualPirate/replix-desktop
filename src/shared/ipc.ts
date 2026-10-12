// The IPC contract between the renderer (UI) and the main process (backend).
// The preload script exposes `window.replix: ReplixApi`; every async method
// is `ipcRenderer.invoke("<namespace>:<method>", input)` and is handled in
// src/main/ipc. Events flow main → renderer on the channels in `Events`.
import type {
  Analysis,
  Brief,
  Cli,
  Defaults,
  Demo,
  JobKind,
  LogLine,
  ProductView,
  ProjectRecord,
  ProtectedItem,
  Scene,
  SceneCore,
  SceneFx,
  VideoFormat,
  VideoSettings,
} from "./types";

/* ---------------- app, db, files ---------------- */

export type AppInfo = {
  version: string;
  platform: NodeJS.Platform;
  userDataDir: string;
  /** Started by the end-to-end tests (REPLIX_E2E=1). */
  e2e: boolean;
};

export type DbSnapshot = {
  projects: ProjectRecord[];
  demos: Demo[];
  settings: { cli: Cli | null; defaults: Defaults | null };
};

/** Whole rows: the renderer sends every project/demo whose object changed. */
export type DbChanges = {
  projects?: { upsert?: ProjectRecord[]; remove?: string[] };
  demos?: { upsert?: Demo[]; remove?: string[] };
  settings?: Partial<DbSnapshot["settings"]>;
};

export type FolderInfo = { path: string; name: string; fileCount: number };
export type AssetKind = "music" | "voice" | "subtitles" | "logo";

/* ---------------- jobs ---------------- */

/** Storyboard edits Claude can ask for in a chat reply. Indexes are 0-based and apply in order. */
export type StoryboardOp =
  | { op: "updateScene"; index: number; patch: Partial<Pick<SceneCore, "title" | "duration" | "narration" | "screen">> }
  | { op: "updateFx"; index: number; patch: Partial<SceneFx> }
  | { op: "addScene"; at: number; scene: SceneCore }
  | { op: "deleteScene"; index: number }
  | { op: "moveScene"; from: number; to: number }
  | { op: "updateSettings"; patch: Partial<VideoSettings> }
  /** The user asked to render now ("make the video", "create it"). */
  | { op: "createVideo" };

export type ChatTurn = { role: "user" | "ai"; text: string };

export type AnalyzeInput = { projectId: string; folder: string; appUrl: string };
export type PlanInput = { projectId: string; demoId: string; analysis: Analysis; brief: Brief; settings: VideoSettings };
export type ChatInput = {
  projectId: string;
  demoId: string;
  analysis: Analysis;
  phase: Demo["phase"];
  brief: Brief;
  scenes: Scene[];
  settings: VideoSettings;
  history: ChatTurn[];
  message: string;
};
export type ReimagineInput = { projectId: string; demoId: string; analysis: Analysis; scenes: Scene[]; index: number };
export type DescribeInput = { projectId: string; demoId: string; analysis: Analysis; scenes: Scene[]; at: number; text: string };
export type FilmInput = {
  projectId: string;
  demoId: string;
  /** The version number this render becomes (max existing + 1). */
  version: number;
  folder: string;
  analysis: Analysis;
  login: ProjectRecord["login"];
  brief: Brief;
  scenes: Scene[];
  settings: VideoSettings;
  format: VideoFormat;
  /** Version to reuse prepared film steps from, if any. */
  basedOn: number | null;
};
export type RenderInput = {
  projectId: string;
  demoId: string;
  /** Version whose prepared film (film.json, views) is re-rendered. */
  fromVersion: number;
  /** New version number for a teaser/update; omit for "other sizes" of fromVersion. */
  version?: number;
  scenes: Scene[];
  settings: VideoSettings;
  format: VideoFormat;
  /** "Get other sizes": writes video-9x16.mp4 / video-1x1.mp4 next to the original. */
  sizeId?: "9x16" | "1x1";
  /** Where fromVersion's folder lives when it isn't this demo's (a duplicated demo or project keeps the original's files). */
  fromProjectId?: string;
  fromDemoId?: string;
};
export type RefreshInput = { projectId: string; folder: string; analysis: Analysis; viewIds: string[]; changedFiles: string[] };

export type JobInputs = {
  analyze: AnalyzeInput;
  plan: PlanInput;
  chat: ChatInput;
  reimagine: ReimagineInput;
  describe: DescribeInput;
  film: FilmInput;
  render: RenderInput;
  refresh: RefreshInput;
};

export type RenderResult = { video: string; thumb: string; duration: number };
export type JobResults = {
  analyze: Analysis;
  plan: { scenes: SceneCore[] };
  chat: { reply: string; ops: StoryboardOp[] };
  reimagine: { scene: Pick<SceneCore, "title" | "narration" | "fx"> };
  describe: { scene: SceneCore };
  film: RenderResult & { protected: ProtectedItem[] };
  render: RenderResult;
  /** Re-transcribed views. `image` points at the new snapshot; approve swaps them in. */
  refresh: { views: ProductView[] };
};

export type JobInfo = {
  jobId: string;
  kind: JobKind;
  projectId: string;
  demoId?: string;
  startedAt: number;
  /** Film/render: the version the job writes. Size renders: the version they resize. */
  version?: number;
  sizeId?: "9x16" | "1x1";
};

export type JobEvent = JobInfo &
  (
    | { type: "log"; lines: LogLine[] } // full list, replaces the previous one
    | { type: "view"; view: ProductView } // analyze: one view transcribed and snapshotted
    | { type: "counts"; screens: number; features: number; workflows: number }
    | { type: "progress"; pct: number; filming?: number; filmed?: number } // film/render
    | { type: "text"; delta: string } // chat: streamed reply text
    | { type: "done"; result: JobResults[JobKind] }
    | { type: "error"; message: string }
    | { type: "cancelled" }
  );

export type WatchInput = {
  demoId: string;
  projectId: string;
  folder: string;
  on: boolean;
  /** View id of each scene in the version on screen, in order. */
  sceneViews: string[];
  views: Pick<ProductView, "id" | "sourceFiles">[];
};
export type WatchChange = { demoId: string; sceneIndex: number; viewId: string; files: string[] } | { demoId: string; checkedAt: number };

/* ---------------- the API ---------------- */

export interface ReplixApi {
  app: { info(): Promise<AppInfo> };
  cli: { detect(): Promise<Cli | null> };
  db: { load(): Promise<DbSnapshot>; save(changes: DbChanges): Promise<void> };
  files: {
    /** Native folder picker (REPLIX_PICK_FOLDER answers it in tests). */
    pickFolder(): Promise<FolderInfo | null>;
    statFolder(path: string): Promise<FolderInfo | null>;
    /** Absolute path of a dropped/picked File (webUtils, synchronous). */
    pathFor(file: File): string;
    /** Copies a music/voice/subtitles/logo file into the demo's assets folder. */
    importAsset(input: { projectId: string; demoId: string; path: string; kind: AssetKind }): Promise<{ path: string; name: string }>;
    /** Save dialog (REPLIX_SAVE_DIR answers it in tests). Copies `from` or writes `text`. Returns the saved path. */
    save(input: { defaultName: string; from?: string; text?: string }): Promise<string | null>;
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
  watch: {
    set(input: WatchInput): Promise<void>;
    onChange(cb: (c: WatchChange) => void): () => void;
  };
  share: {
    /** Starts the local share server if needed and returns the version's link. */
    link(input: { demoId: string; version: number }): Promise<string>;
  };
  shell: { openExternal(url: string): Promise<void> };
}

/** Main → renderer event channels. */
export const Events = { job: "jobs:event", watch: "watch:change" } as const;

declare global {
  interface Window {
    replix: ReplixApi;
  }
}
