// Domain types shared by the main process (backend) and the renderer (UI).
// Ported from the Next.js prototype's lib/store.ts, lib/storyboard.ts and
// lib/taskly.ts. The prototype's fixed Taskly "mock screens" became real
// "views": HTML transcriptions of the user's product that Claude Code writes
// during analysis (see ARCHITECTURE.md).

export type Phase = "understanding" | "login" | "brief" | "storyboard" | "creating" | "done";
export type VideoFormat = "16:9" | "9:16" | "1:1";
export type ToolsTab = "scene" | "audio" | "captions" | "brand";
export type CaptionFont = "sans" | "serif" | "mono" | "rounded" | "condensed";
export type CaptionFill = "none" | "solid" | "glass" | "highlight" | "outline";

export type VideoSettings = {
  voice: "ava" | "leo" | "maya" | "sam" | "upload" | "none";
  /** Display name of an uploaded voiceover. */
  voiceFile: string | null;
  /** Absolute path of the imported voiceover copy (main process owns the file). */
  voiceSrc?: string | null;
  speed: "0.8" | "1" | "1.2";
  tone: "professional" | "friendly" | "energetic";
  music: "soft-focus" | "bright-start" | "calm-drive" | "pulse" | "upload" | "none";
  musicFile: string | null;
  musicSrc?: string | null;
  musicVolume: number;
  narrationVolume: number;
  duckMusic: boolean;
  soundEffects: "auto" | "manual" | "off";
  captions: boolean;
  captionPreset: "minimal" | "bold" | "boxed" | "glass" | "custom";
  captionFont: CaptionFont;
  captionWeight: 400 | 500 | 600 | 700 | 800;
  captionCase: "normal" | "upper";
  captionFill: CaptionFill;
  captionFillColor: string;
  captionFillOpacity: number;
  captionSize: number;
  captionPosition: "top" | "middle" | "bottom";
  /** Nudge from the anchor, in % of the frame. */
  captionX: number;
  captionY: number;
  captionColor: string;
  subtitlesFile: string | null;
  subtitlesSrc?: string | null;
  brand: "default" | "upload" | "none";
  logoFile: string | null;
  /** Small data URL so the logo survives a refresh. */
  logoUrl: string | null;
};

/* ---------------- storyboard ---------------- */

export type Zoom = "off" | "gentle" | "strong";
export type ClickFx = "none" | "ripple" | "ring";
export type Transition = "cut" | "fade" | "slide" | "zoom";

export type SceneFx = {
  zoom: Zoom;
  focusMode: "auto" | "manual";
  /** The `data-target` id (inside the scene's view) the cursor, zoom and highlight aim at. */
  target: string;
  cursor: boolean;
  click: ClickFx;
  highlight: boolean;
  callout: boolean;
  calloutText: string;
  calloutPos: "auto" | "top" | "bottom";
  transition: Transition;
  /** Playback speed of the recorded action (1 = real time). */
  speed: number;
};

export type SceneCore = {
  title: string;
  /** Seconds, 3–20. */
  duration: number;
  narration: string;
  /** View id (ProductView.id) this scene films. Was `MockKind` in the prototype. */
  screen: string;
  fx: SceneFx;
  /** Filmed after a code change: the view's updated look. */
  updated?: boolean;
};
export type Scene = SceneCore & { id: string; defaults: SceneCore; touched: string[] };

/* ---------------- what Replix understood (analysis) ---------------- */

/** A clickable / focusable element inside a view, matched by `data-target` in its HTML. */
export type ViewTarget = { id: string; label: string };
/** Bounds of a target inside the 1280×720 view, in CSS px. Measured by the main process. */
export type TargetBox = ViewTarget & { x: number; y: number; w: number; h: number };

/**
 * A view is one transcribed screen of the user's product: a self-contained
 * 1280×720 HTML file Claude Code writes from the real source. The main
 * process snapshots it to a PNG and measures its targets.
 */
export type ProductView = {
  id: string;
  name: string;
  /** Route in the product, e.g. "/projects/:id/board". */
  path: string;
  /** One sentence a narrator could say over this view. */
  line: string;
  /** Absolute paths, filled by the main process. */
  html: string;
  image: string;
  targets: TargetBox[];
  defaultTarget: string;
  /** Source files (relative to the project folder) this view was transcribed from. */
  sourceFiles: string[];
  updatedAt: number;
};

/** Every route/screen found. Several screens can share one transcribed view. */
export type ProductScreen = { id: string; name: string; path: string; view: string };
export type ProductFeature = { id: string; name: string; description: string; screenId: string; starred: boolean; hidden: boolean };
export type ProductWorkflow = { id: string; name: string; steps: number };
export type PromptSuggestion = { label: string; seconds: number; purpose: string; prompt: string };
export type SceneIdea = { label: string; match: string[] };

export type Analysis = {
  productName: string;
  /** Lowercase phrase that reads after the name: "Taskly, project management for small teams". */
  summary: string;
  /** "Next.js app", "Vite + React app"… */
  framework: string;
  fileCount: number;
  /** The product has a sign-in screen, so the login question is asked. */
  hasLogin: boolean;
  views: ProductView[];
  screens: ProductScreen[];
  features: ProductFeature[];
  workflows: ProductWorkflow[];
  interactions: string[];
  /** Brief suggestions ("Full product tour · 60s"…), written for this product. */
  suggestions: PromptSuggestion[];
  /** Ideas for new scenes (Add a scene dialog). */
  ideas: SceneIdea[];
};

/* ---------------- projects, demos, versions ---------------- */

export type ChatCard = "activity" | "login" | "brief" | "storyboard" | "creating" | "video" | "ready" | "update" | "error";
export type ChatMessage = {
  id: string;
  role: "ai" | "user" | "event";
  text: string;
  card?: ChatCard;
  key?: string;
  /** For `card: "error"`: what "Try again" re-runs. */
  retry?: JobKind;
};

export type Brief = { prompt: string; seconds: number | null; format: VideoFormat; purpose: string | null };

export type LogLine = { label: string; state: "done" | "active" | "waiting" };

export type ProjectRecord = {
  id: string;
  name: string;
  appUrl: string;
  code: {
    source: "folder" | null;
    /** Folder name, for display. */
    value: string;
    /** Absolute folder path on this computer. */
    path?: string;
    fileCount?: number;
  };
  createdAt: number;
  updatedAt: number;
  analysis: Analysis | null;
  /** The "Reading your code…" log, kept after analysis finishes. */
  analysisLog?: LogLine[];
  login: { mode: "once" | "test" | null; email: string };
  archived: boolean;
};

/** Something Replix blurred or replaced while filming ("Before you share"). */
export type ProtectedItem = { text: string; scene: number };

/** A rendered video. Every render adds a version; older ones stay as they were. */
export type Version = {
  number: number;
  scenes: Scene[];
  settings: VideoSettings;
  format?: VideoFormat;
  createdAt: number;
  downloadedAt?: number;
  /** Shown instead of "Version N", e.g. "15s teaser". */
  name?: string;
  /** Who can watch the share link. */
  access?: "private" | "link";
  /** Absolute paths, filled when the render finishes. */
  video?: string;
  thumb?: string;
  /** Real length of the mp4 in seconds. */
  duration?: number;
  protected?: ProtectedItem[];
  /** Other sizes rendered from this version: "9x16" / "1x1" → absolute mp4 path. */
  sizes?: Partial<Record<"9x16" | "1x1", string>>;
};

/** "Keep it up to date": watching the project folder for code changes. */
export type DemoWatch = {
  on: boolean;
  /** When watching was turned on. */
  since: number | null;
  /** A change that affects a scene was found. */
  changed: boolean;
  /** An update is waiting for review. */
  pending: boolean;
  /** Last time the folder was checked. */
  checkedAt?: number | null;
  /** The affected scene (index into the version's scenes) and view. */
  sceneIndex?: number;
  viewId?: string;
  /** Snapshot of the re-transcribed view, for the review dialog. */
  updatedImage?: string;
  /** The re-transcribed view from the refresh job; swapped into the analysis on Approve. */
  updatedView?: ProductView;
  changedFiles?: string[];
};

export type Demo = {
  id: string;
  projectId: string;
  name: string;
  /** False until the user or the brief gives the demo a real name. */
  named: boolean;
  phase: Phase;
  createdAt: number;
  updatedAt: number;
  brief: Brief;
  scenes: Scene[];
  chat: ChatMessage[];
  settings: VideoSettings;
  selectedSceneId: string | null;
  tab: ToolsTab;
  createStartedAt: number | null;
  /** Scenes or settings changed since the version on screen was rendered. */
  needsUpdate: boolean;
  versions: Version[];
  /** The version on screen, or null before the first render. */
  version: number | null;
  /** A new draft started from this version. */
  basedOn?: number | null;
  /** Canvas shows the ready state (after a download) instead of the editor. */
  ready?: boolean;
  /** Set by flows that render straight to the ready state (update, teaser). */
  afterCreate?: { name?: string; note?: string } | null;
  watch?: DemoWatch;
};

/** Settings > General: what new demos start with. */
export type Defaults = { voice: "ava" | "leo" | "maya" | "sam"; format: VideoFormat; captions: boolean };

/** The Claude Code CLI found on this computer. */
export type Cli = { version: string; path: string };

/* ---------------- jobs (long-running backend work) ---------------- */

export type JobKind =
  | "analyze" // understand the project folder (Claude Code + skill)
  | "plan" // brief → storyboard scenes (Claude Code prompt)
  | "chat" // a chat message in storyboard/done → reply + storyboard ops
  | "reimagine" // another idea for one scene
  | "describe" // "Describe it" in Add a scene → one scene
  | "film" // storyboard → video (Claude Code + skill + render engine)
  | "render" // re-render a version without Claude (other sizes, teaser)
  | "refresh"; // re-transcribe views whose source changed (Keep it up to date)

export type JobStatus = "running" | "done" | "error" | "cancelled";
