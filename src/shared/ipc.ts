// The IPC contract between the renderer (UI) and the main process (backend).
// The preload script exposes `window.replix: ReplixApi`; every async method
// is `ipcRenderer.invoke("<namespace>:<method>", input)` and is handled in
// src/main/ipc. Events flow main → renderer on the channels in `Events`.
import type { Agent, Cli, Demo, Effort, JobKind, Model, Music, OptionKey, Options, Project, Step, Style, UserStyle, UserTrack } from "./types";

/* ---------------- db, files ---------------- */

/** `cli`: Claude Code, `codex`: Codex, as last detected. `model` and `effort`: what new demos start with (the last one picked).
 *  `defaultMusic`: the track new demos start with (Music page › Make default); null = DEFAULT_OPTIONS.music.
 *  `favoriteStyles`: the styles starred in the style browser, at the top of the Style menu. */
export type Settings = { cli: Cli | null; codex: Cli | null; model: Model | null; effort: Effort | null; defaultMusic: Music | null; favoriteStyles: Style[] };

export type DbSnapshot = { projects: Project[]; demos: Demo[]; settings: Settings };

/** Whole rows: the renderer sends every project/demo whose object changed. */
export type DbChanges = {
  projects?: { upsert?: Project[]; remove?: string[] };
  demos?: { upsert?: Demo[]; remove?: string[] };
  settings?: Partial<Settings>;
};

export type FolderInfo = { path: string; name: string };

/** A video file the user picked or dropped (styles.pickVideo / probe). Seconds, px; `poster`: a 320-wide JPEG data URL. */
export type VideoInfo = { path: string; name: string; duration: number; width: number; height: number; fps: number; poster: string };

/** The Export… dialog's sizes: the version's mp4, and its 4K file when an earlier export made it. */
export type ExportInfo = { hdBytes: number; fourK: { path: string; bytes: number } | null };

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

/** The model's agent (Claude Code or Codex) writes index.html (fresh process, the skill), then it's rendered. */
export type MakeInput = JobBase & {
  /** The project's code folder (read-only). */
  folder: string;
  model: Model;
  effort: Effort;
  /** The demo's style: which skill runs. */
  style: Style;
  /** Empty when only Length changed. */
  prompt: string;
  /** Earlier prompts of this demo, oldest first, at most 5. */
  history: string[];
  /** Reference pictures sent with this prompt (files.addImage paths). */
  images: string[];
  /** The latest version's index.html, or null for v1. */
  previous: string | null;
  changed: OptionKey[];
};

/** No agent: the latest index.html rendered again with new options. */
export type RenderInput = JobBase & { previous: string };

/** Export… › 4K: the version's index.html rendered at twice its size into v<N>/4k/ (once per version), then copied
 *  to `to`, a path files.pickSave returned. `runId` is the export card's id. */
export type ExportInput = JobBase & { html: string; to: string };

/** A pass of a user style: the writer skill builds styles/<styleId>/pass<pass>/ and it is test-rendered. Main reads
 *  everything else from the row. `pass`: the row's pass + 1 (a retry sends the same pass again). `prompt`: what to
 *  change, "" for pass 1. Its JobInfo: projectId "", demoId = styleId, version = pass. */
export type StyleInput = { styleId: string; runId: string; pass: number; prompt: string };

export type JobInputs = { make: MakeInput; render: RenderInput; export: ExportInput; style: StyleInput };

export type RenderResult = { html: string; video: string; thumb: string; frame: string; duration: number; caption: string | null };

export type JobInfo = { jobId: string; kind: JobKind; projectId: string; demoId: string; runId: string; version: number };

export type JobEvent = JobInfo &
  (
    | { type: "steps"; steps: Step[] } // the full list, replaces the previous one
    | { type: "done"; result: RenderResult } // make and render
    | { type: "exported"; path: string } // an export's end: the saved file
    | { type: "styled"; style: UserStyle } // a style pass's end: the row as saved
    | { type: "error"; message: string }
    | { type: "stopped" } // the user stopped it (jobs.cancel)
  );

/* ---------------- updates ---------------- */

export type UpdateState =
  | { status: "idle" }
  | { status: "available"; version: string } // found (and downloading, where the app installs updates itself)
  | { status: "ready"; version: string } // downloaded: Restart installs it
  | { status: "error"; message: string };

export type UpdateSnapshot = {
  state: UpdateState;
  /** The running app's version. */
  version: string;
  /** False in dev, in an unpacked Linux build and in e2e runs: nothing checks. */
  enabled: boolean;
  /** False on macOS and an installed deb: `install` opens the releases page instead. */
  canInstall: boolean;
};

/* ---------------- the API ---------------- */

export interface ReplixApi {
  /** REPLIX_E2E=1: a test run (no session replay). */
  e2e: boolean;
  /** Each agent's CLI on this computer (looked up in parallel), null when it isn't installed. */
  cli: { detect(): Promise<Record<Agent, Cli | null>> };
  db: {
    load(): Promise<DbSnapshot>;
    save(changes: DbChanges): Promise<void>;
    /** Quitting: main waits (up to 2 s) until `cb` has saved what's pending. */
    onFlush(cb: () => Promise<void>): void;
  };
  files: {
    /** Native folder picker (REPLIX_PICK_FOLDER answers it in tests). */
    pickFolder(): Promise<FolderInfo | null>;
    /** Save dialog (REPLIX_SAVE_DIR answers it in tests) that copies `from`. Returns the saved path. */
    save(input: { defaultName: string; from: string }): Promise<string | null>;
    /** The save dialog only (REPLIX_SAVE_DIR answers it with <dir>/<defaultName>): where an export job may write. Main
     *  remembers the path; jobs.start("export") takes only a remembered one, once. */
    pickSave(input: { defaultName: string }): Promise<string | null>;
    /** The size of a version's mp4 and of its kept 4K file, if any. Both paths under <userData>. */
    exportInfo(input: { video: string; html: string }): Promise<ExportInfo>;
    reveal(path: string): Promise<void>;
    /** Saves a picture dropped on the chat into the demo's images/ folder (`type`: one of IMAGE_TYPES). Returns its path. */
    addImage(input: { projectId: string; demoId: string; type: string; data: ArrayBuffer }): Promise<string>;
    /** URL the renderer can use in <img>/<video> for a local file (rx-file:// protocol, synchronous). */
    url(path: string): string;
    /** A dropped File's absolute path (webUtils.getPathForFile, synchronous; "" when it has none). */
    pathOf(file: File): string;
  };
  /** The user's own tracks (the Music page). Main writes their rows and files; the renderer never saves them. */
  music: {
    /** Every track, removed ones too (a demo may still use one), in the order they were added. */
    list(): Promise<UserTrack[]>;
    /** Copies a picked or dropped file (`name`: its file name) into <userData>/music and measures it. Throws
     *  "Couldn't read this file. …" when it isn't audio ffmpeg can read. */
    add(input: { name: string; data: ArrayBuffer }): Promise<UserTrack>;
    /** Trimmed, 1–120 characters. */
    rename(id: string, name: string): Promise<UserTrack>;
    /** Leaves the library; its file stays while a demo uses it. */
    remove(id: string): Promise<void>;
  };
  /** The user's own styles, made from a video (the style browser's Yours). Main writes their rows and files. */
  styles: {
    /** Every style, removed ones too (a demo may still use one), in the order made. */
    list(): Promise<UserStyle[]>;
    /** Open dialog for an mp4, mov, webm or m4v (REPLIX_PICK_VIDEO answers it in tests): its probe, or null. */
    pickVideo(): Promise<VideoInfo | null>;
    /** Reads a video file (a dropped one: files.pathOf). Throws "Couldn't read that file as a video. …". */
    probe(path: string): Promise<VideoInfo>;
    /** Copies the video into Replix and adds the row (pass 0, no run). `tryOn.html`: a version's index.html under
     *  <userData>. Throws on a video over 2:00 or under 3 s. Then jobs.start("style", …) makes pass 1. */
    create(input: { path: string; label: string; short: string; description: string; tryOn: { html: string; options: Options; title: string } }): Promise<UserStyle>;
    /** Trimmed: label 1–40, short 1–16 characters. */
    rename(id: string, input: { label: string; short: string }): Promise<UserStyle>;
    /** Stops its job and leaves the list; its files stay while a demo uses it. */
    remove(id: string): Promise<void>;
  };
  /** Verify email to download (VERIFY_EMAIL_TO_DOWNLOAD): main calls the backend and keeps the verified email.
   *  `email`: ≤ 254 characters, trimmed and lower-cased by main. */
  verify: {
    /** This computer's verified email, or null. */
    status(): Promise<string | null>;
    /** Emails a magic link. Throws the line the dialog shows (offline, bad address, rate limited, send failed). */
    send(email: string): Promise<void>;
    /** Whether the link was clicked (false on any failure); true saves the email. */
    check(email: string): Promise<boolean>;
  };
  jobs: {
    start<K extends JobKind>(kind: K, input: JobInputs[K]): Promise<{ jobId: string }>;
    list(): Promise<JobInfo[]>;
    /** Stop: aborts the job of run (or export) card `runId`, which then ends with a `stopped` event. An unknown runId does nothing. */
    cancel(runId: string): Promise<void>;
    onEvent(cb: (e: JobEvent) => void): () => void;
  };
  updates: {
    state(): Promise<UpdateSnapshot>;
    /** Checks the release feed now; answers the state after the check. */
    check(): Promise<UpdateSnapshot>;
    /** Restart into the downloaded update, or (`canInstall` false) open the releases page. */
    install(): Promise<void>;
    onChange(cb: (s: UpdateSnapshot) => void): () => void;
  };
}

/** Main → renderer event channels. */
export const Events = { job: "jobs:event", flush: "db:flush", flushed: "db:flushed", update: "updates:changed" } as const;

declare global {
  interface Window {
    replix: ReplixApi;
  }
}
