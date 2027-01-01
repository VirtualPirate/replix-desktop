// Domain types shared by the main process (backend) and the renderer (UI).
// One project = one folder of code. A demo is one conversation: every message
// that runs makes a new version (index.html written by Claude Code or Codex, rendered to mp4).

export type VideoFormat = "16:9" | "9:16" | "1:1";
/** Render frames per second. */
export type Fps = 30 | 60;
export type Voice = "off" | "ava" | "leo" | "maya" | "sam";
/** A bundled track (resources/music), Off, or one of the user's tracks (`u-…`, a UserTrack id). */
export type Music =
  | "off" | "soft-focus" | "bright-start" | "calm-drive" | "pulse"
  | "advertising-marketing" | "presentation" | "inspiration" | "corporate-time" | "technology"
  | "digital-technology" | "corporate-ambient" | "medical-tech" | "traveling" | "down-under" | "interview"
  | `u-${string}`;
export type CaptionFont = "sans" | "serif" | "mono" | "rounded" | "condensed";
export type CaptionFill = "none" | "solid" | "glass" | "highlight" | "outline";
export type CaptionPreset = "minimal" | "bold" | "boxed" | "glass" | "highlight" | "outline" | "editorial" | "loud" | "soft" | "terminal" | "custom";

/** How captions look. The text and timing come from the version's timeline. */
export type CaptionStyle = {
  captions: boolean;
  captionPreset: CaptionPreset;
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
};

/** The chrome around the app in the video. */
export type Frame = "none" | "browser" | "window" | "laptop";

/** The Tools panel. Only `length` and `frame` change the agent's HTML; the rest apply at render time. */
export type Options = CaptionStyle & {
  voice: Voice;
  music: Music;
  /** Target seconds, or null for Auto. */
  length: number | null;
  format: VideoFormat;
  fps: Fps;
  autoZoom: boolean;
  /** Optional so options saved before frames existed stay valid; read it with `frameOf`. */
  frame?: Frame;
};

/** One composer pill per key, in tab order. */
export type OptionKey = "voice" | "music" | "captions" | "length" | "format" | "fps" | "autoZoom" | "frame";

/** The coding agent that writes a version: Claude Code or Codex. A demo's model decides which one runs. */
export type Agent = "claude" | "codex";
/** A model id its agent's CLI takes: one it lists (Cli.models), or one of the fallback lists in options.ts. */
export type Model = string;
export type ModelInfo = { id: Model; agent: Agent; label: string; description: string };
/** `claude --effort <level>`, `codex -c model_reasoning_effort=<level>`. */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type ToolsTab = "audio" | "captions" | "video";
/** What kind of video a demo is (one skill each). Picked before v1, fixed from v1 on. A built-in style (STYLES in
 *  options.ts) or one the user made from a video (a UserStyle id). */
export type BuiltinStyle = "walkthrough" | "polished" | "launch" | "spotlight" | "neon" | "airy" | "aurora" | "halo" | "kinetic" | "sky";
/** "s-" + crypto.randomUUID() */
export type UserStyleId = `s-${string}`;
export type Style = BuiltinStyle | UserStyleId;

/** A line of a progress card. The last one that isn't done is the current step. `detail`: how far it is ("5 of 10"). */
export type Step = { label: string; done: boolean; detail?: string };

export type Project = {
  id: string;
  name: string;
  /** Absolute path of the code folder (read-only for the agent). */
  folder: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
};

/** A finished version. Every run adds one; older ones stay as they were. */
export type Version = {
  number: number;
  createdAt: number;
  /** What it was rendered with. */
  options: Options;
  /** Absolute paths. */
  html: string;
  video: string;
  /** The first caption's frame, letterboxed in the version's format (version card). */
  thumb: string;
  /** The same frame without letterbox: the 1280×800 stage (caption preview). */
  frame: string;
  duration: number;
  /** The first caption's text, or null when there are none. */
  caption: string | null;
};

/** `export`: Export… › 4K, a version rendered again at twice its size and saved where the user picked. `style`: a
 *  pass of a user style (Claude Code with the writer skill, then a test render). */
export type JobKind = "make" | "render" | "export" | "style";

export type ChatMessage =
  /** What was sent: the prompt (may be empty) and every option, with the ones changed since the last Send.
   *  `style`: only on messages sent while the demo had no version. `images`: reference pictures dropped on the chat
   *  (absolute paths under the demo's images/), only with a prompt. */
  | { id: string; role: "user"; text: string; options: Options; changed: OptionKey[]; style?: Style; images?: string[] }
  /** A progress card. `message` is the user message it runs. */
  | { id: string; role: "run"; kind: JobKind; version: number; steps: Step[]; message: string }
  | { id: string; role: "version"; version: number }
  /** A failed run, or one the user stopped (`stopped`). Try again re-sends `message`. */
  | { id: string; role: "error"; version: number; text: string; message: string; stopped?: true }
  /** Export… › 4K of `version`, at the end of the chat. Not a run: it never turns Send off. `path`: the saved file
   *  (saved); `text`: why it failed (error). */
  | { id: string; role: "export"; version: number; status: "running" | "saved" | "stopped" | "error"; steps: Step[]; path?: string; text?: string };

export type Demo = {
  id: string;
  projectId: string;
  name: string;
  model: Model;
  effort: Effort;
  /** Changeable only while there is no version and no run in progress. */
  style: Style;
  /** The Tools panel's current values (what the next Send carries). */
  options: Options;
  /** Pills set since the last Send (yellow). */
  changed: OptionKey[];
  tab: ToolsTab;
  chat: ChatMessage[];
  versions: Version[];
  createdAt: number;
  updatedAt: number;
};

/** A rectangle in stage px (the 1280×800 stage, browser bar included). */
export type Box = { x: number; y: number; w: number; h: number };

/** What a version's index.html does over time, recorded by the skeleton's engine (`window.__timeline`). Seconds. */
export type Timeline = {
  duration: number;
  captions: { text: string; start: number; end: number }[];
  pointer: ({ type: "move"; time: number; end: number; box: Box } | { type: "click"; time: number; box: Box })[];
  /** The page moves its own camera (the launch, spotlight, neon, airy, aurora, halo, kinetic and sky styles): auto zoom never applies. */
  camera?: boolean;
  /** Sound effects the page cued (SFX in src/main/render/audio.ts), mixed in like the clicks. */
  sfx?: { type: Sfx; time: number }[];
};
export type Sfx = "swish" | "whoosh" | "pop" | "press" | "chime" | "sparkle" | "ting" | "glint" | "key" | "count" | "impact" | "riser" | "boom" | "puff" | "cheer" | "snap" | "typing" | "blip" | "hiss" | "tick";

/** A music file the user added (music.add), copied to <userData>/music/<id>.<ext>. */
export type UserTrack = {
  /** "u-" + crypto.randomUUID() */
  id: `u-${string}`;
  /** The file name without its extension, at add time; renamable. */
  name: string;
  /** Absolute path of Replix's copy. */
  file: string;
  ext: "mp3" | "wav" | "m4a" | "ogg" | "flac";
  /** Seconds. */
  duration: number;
  /** Integrated loudness, measured once at add. */
  lufs: number;
  /** ms */
  addedAt: number;
  /** Removed from the library; the file stays while a demo uses it. */
  removed: boolean;
};

/** A style the user made from a video file (styles.create + a "style" job). Main writes these rows. */
export type UserStyle = {
  id: UserStyleId;
  /** "Name", 1–40 characters. */
  label: string;
  /** "Short name" (Style menu), 1–16 characters. */
  short: string;
  /** "What it looks like", ≤ 160; "" until the first pass writes one. */
  description: string;
  /** "Walkthrough" | "Launch" | "Explainer"; "" until the first pass is ready. */
  purpose: string;
  /** ≤ 40, "" until ready. */
  bestFor: string;
  /** e.g. "35–45 s", "" until ready. */
  length: string;
  /** The engine sets __timeline.camera (Tools panel notes). */
  ownCamera: boolean;
  /** Replix's copy of the video (styles/<id>/reference.<ext>); `name`: the picked file's name. Seconds, px. */
  reference: { file: string; name: string; duration: number; width: number; height: number; fps: number };
  /** Abs path of a still of the reference: the style's picture. */
  poster: string;
  /** The version the style is tried on; title e.g. "Invite a teammate v3". */
  tryOn: { html: string; options: Options; title: string };
  /** The last pass that finished, 0 = none yet. */
  pass: number;
  /** That pass's test render (mp4), the "Your screens" player. */
  proof: string | null;
  run: { runId: string; pass: number; prompt: string; state: "making" | "failed" | "stopped"; steps: Step[]; error?: string; startedAt: number } | null;
  /** ms */
  createdAt: number;
  /** Deleted; the files stay while a demo uses it (GC as music). */
  removed: boolean;
};

/** An agent's CLI found on this computer. `models`: the ones it lists (claudeModels, codexModels in main/cli.ts), none if it can't say. */
export type Cli = { version: string; path: string; models?: ModelInfo[] };
