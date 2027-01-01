// Option values and labels shared by main (validation, render steps) and the renderer (Tools, pills, the run kind).
import type { Agent, BuiltinStyle, CaptionPreset, Cli, Effort, Fps, Frame, Model, ModelInfo, Music, OptionKey, Options, Style, UserStyleId, VideoFormat, Voice } from "./types";

/** The agents Replix can run: `bin` is the CLI it looks for, `install` the command that installs it. */
export const AGENTS: { id: Agent; name: string; bin: string; install: string }[] = [
  { id: "claude", name: "Claude Code", bin: "claude", install: "npm install -g @anthropic-ai/claude-code" },
  { id: "codex", name: "Codex", bin: "codex", install: "npm install -g @openai/codex" },
];
export const agentOf = (id: Agent) => AGENTS.find((a) => a.id === id) ?? AGENTS[0];

/** For a Claude Code that can't list its models (an older one, a changed format). */
const CLAUDE_MODELS: ModelInfo[] = [
  { id: "claude-fable-5-2", agent: "claude", label: "Fable 5.2", description: "Deepest reasoning. Uses the most plan." },
  { id: "claude-opus-5-6", agent: "claude", label: "Opus 5.6", description: "Most capable. Best plans and edits." },
  { id: "claude-sonnet-5-6", agent: "claude", label: "Sonnet 5.6", description: "Faster, uses less of your plan." },
  { id: "claude-haiku-5-5", agent: "claude", label: "Haiku 5.5", description: "Fastest. Fine for small edits." },
];
/** For a Codex that can't list its models (`codex debug models` failed). */
const CODEX_MODELS: ModelInfo[] = [
  { id: "gpt-6-astra", agent: "codex", label: "GPT-6-Astra", description: "Most capable. Best plans and edits." },
  { id: "gpt-5.6-sol", agent: "codex", label: "GPT-5.6-Sol", description: "Older workhorse. Good for most demos." },
  { id: "gpt-5.6-terra", agent: "codex", label: "GPT-5.6-Terra", description: "Older, balanced. Fine for simple flows." },
  { id: "gpt-5.6-luna", agent: "codex", label: "GPT-5.6-Luna", description: "Older, fastest. Fine for small edits." },
];
/** The agent's models, in its order: the ones its found CLI lists, else the list above. */
export const agentModels = (agent: Agent, cli: Cli | null): ModelInfo[] => cli?.models ?? (agent === "codex" ? CODEX_MODELS : CLAUDE_MODELS);

/** "claude-opus-5-6" (or with a date after it) → its family and version. */
const claudeId = (id: Model) => {
  const m = id.match(/^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?$/);
  return m && { family: m[1], version: Number(m[2]) * 100 + Number(m[3] ?? 0), label: `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` };
};
/** "claude-opus-5-6" → "Opus 5.6"; any other id as it is. Also names a model its CLI no longer lists. */
export const modelLabel = (id: Model): string => claudeId(id)?.label ?? id;
const newest = (models: ModelInfo[], family: string | undefined): Model | undefined =>
  models.filter((m) => family && claudeId(m.id)?.family === family).sort((a, b) => claudeId(b.id)!.version - claudeId(a.id)!.version)[0]?.id;

/** The model menu's Recommended row and where a new demo on the agent starts: the newest Opus, or GPT-6-Astra when
 *  the found Codex lists it (its catalog puts GPT-6.1-Sol first), else the agent's first model. */
export const recommendedModel = (agent: Agent, cli: Cli | null): Model => {
  const models = agentModels(agent, cli);
  return (agent === "claude" ? newest(models, "opus") : models.find((m) => m.id === "gpt-6-astra")?.id) ?? models[0].id;
};
/** Where a new demo starts when `id` is the remembered model: a Claude model moves on to the newest of its family. */
export const currentModel = (id: Model, cli: Cli | null): Model =>
  modelAgent(id) === "codex" ? id : (newest(agentModels("claude", cli), claudeId(id)?.family) ?? recommendedModel("claude", cli));
/** By the id alone, so a demo keeps its agent when the CLI stops listing its model. */
export const modelAgent = (id: Model): Agent => (id.startsWith("claude-") ? "claude" : "codex");

export const EFFORTS: { id: Effort; label: string; description: string }[] = [
  { id: "low", label: "Low", description: "Quick pass, fewest tokens." },
  { id: "medium", label: "Medium", description: "Balanced." },
  { id: "high", label: "High", description: "Default. Careful plans." },
  { id: "xhigh", label: "Extra high", description: "Slower, more thorough." },
  { id: "max", label: "Max", description: "Deepest. Uses the most plan." },
];
export const DEFAULT_EFFORT: Effort = "high";

/** `label` on the cards, `short` on tags and pills. `purpose`, `bestFor` and `length` (the skill's Auto length) in the
 *  style browser. `reference`: the video the style was made after (`youtube`: its video id), mirroring the skill's
 *  assets/REFERENCE.md; the browser plays it. Each style's skill folder: skillDir in src/main/paths.ts. */
export const STYLES: { id: BuiltinStyle; label: string; short: string; description: string; purpose: string; bestFor: string; length: string; reference?: { title: string; by: string; seconds: number; youtube: string } }[] = [
  { id: "walkthrough", label: "Walkthrough", short: "Walkthrough", description: "Clicks through the flow in your app, step by step.", purpose: "Walkthrough", bestFor: "Docs, onboarding, how-tos", length: "30–60 s" },
  { id: "polished", label: "Polished walkthrough", short: "Polished", description: "The same flow with motion: titles, transitions, callouts.", purpose: "Walkthrough", bestFor: "Product pages, sales demos", length: "30–60 s" },
  { id: "launch", label: "Launch video", short: "Launch", description: "A promo cut: kinetic type, your screens in 3D, a logo end card.", purpose: "Launch", bestFor: "Launch day, social posts", length: "25–35 s", reference: { title: "Best SaaS Product Launch Ad Video | LangEase", by: "Zelios - Animated Video Production", seconds: 33, youtube: "SgmuplXU2iY" } },
  { id: "spotlight", label: "Spotlight", short: "Spotlight", description: "One task told by your UI, one piece at a time, with big button presses.", purpose: "Launch", bestFor: "Product announcements, landing pages", length: "35–50 s" },
  { id: "neon", label: "Neon promo", short: "Neon", description: "A dark promo: glowing type, your screens lit in neon, a logo sting.", purpose: "Launch", bestFor: "Launch day, social posts", length: "30–50 s" },
  { id: "airy", label: "Airy explainer", short: "Airy", description: "An explainer: a person's problem, how it works, then your screens floating on a soft haze.", purpose: "Explainer", bestFor: "Landing pages, pitch decks", length: "45–70 s", reference: { title: "SaaS Explainer Video for YC AI Startup 🚀 Best Product Demo Video Example", by: "What a Story", seconds: 74, youtube: "PTr5T87ViW4" } },
  { id: "aurora", label: "Aurora teaser", short: "Aurora", description: "A short dark teaser: your screens as glass in a beam of light, a 3D card ring, a logo on a glowing horizon.", purpose: "Launch", bestFor: "Teasers, social posts", length: "20–35 s", reference: { title: "Top SaaS Marketing Video Example | NeuraFlow", by: "Zelios - Animated Video Production", seconds: 20, youtube: "aSte18D2_YE" } },
  { id: "halo", label: "Halo launch", short: "Halo", description: "A bright launch film: words that land one by one on glowing brand rings, your screens lit up and up close, a logo build.", purpose: "Launch", bestFor: "Launch day, landing pages", length: "45–65 s", reference: { title: "Best Product Launch Video for Startups in 2026", by: "Sebastian | SaaS Explainer Videos", seconds: 63, youtube: "otlWhoTRUsw" } },
  { id: "kinetic", label: "Kinetic tour", short: "Kinetic", description: "A feature tour in kinetic type: headlines that build word by word over your screens in 3D, on white with dark interludes.", purpose: "Explainer", bestFor: "Product pages, sales demos", length: "50–80 s", reference: { title: "The Best Product Demo Video for SaaS Companies", by: "Sebastian | SaaS Explainer Videos", seconds: 82, youtube: "q7N6fiUzfSU" } },
  { id: "sky", label: "Sky story", short: "Sky", description: "A calm story told in words: typed lines on white, your brand rises over the clouds, your screens float up close.", purpose: "Explainer", bestFor: "Landing pages, sales decks", length: "45–70 s", reference: { title: "The SaaS Explainer Video Your Prospects Won't Skip", by: "Sebastian | SaaS Explainer Videos", seconds: 64, youtube: "UqPPNJmyJdM" } },
];
export const DEFAULT_STYLE: BuiltinStyle = "polished";
/** A style the user made (a UserStyle id). Shape only, like USER_TRACK. */
export const USER_STYLE = /^s-[A-Za-z0-9-]{1,64}$/;
export const isUserStyle = (s: Style): s is UserStyleId => s.startsWith("s-");

/** Pictures the chat takes as reference (the ones Claude Code's Read shows as images) → their file extension. */
export const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

/** The Kokoro voices in src/main/render/audio.ts (VOICES), then Off. */
export const VOICES: { id: Voice; name: string; label: string }[] = [
  { id: "ava", name: "Ava", label: "Ava (warm)" },
  { id: "leo", name: "Leo", label: "Leo (calm)" },
  { id: "maya", name: "Maya", label: "Maya (energetic)" },
  { id: "sam", name: "Sam", label: "Sam (neutral)" },
  { id: "off", name: "Off", label: "Off" },
];

/** The bundled tracks in resources/music (src/main/render/audio.ts TRACKS), by mood, then Off. `duration`: seconds.
 *  `lufs`: the file's loudness from audio.ts TRACKS, which the Audio tab's preview levels it by. */
export const TRACKS: { id: Music; label: string; mood?: string; artist?: string; duration?: number; lufs?: number }[] = [
  { id: "advertising-marketing", label: "Advertising marketing", mood: "Upbeat", artist: "AtlasAudio", duration: 156.0, lufs: -8.7 },
  { id: "presentation", label: "Presentation", mood: "Upbeat", artist: "STAROSTIN", duration: 213.0, lufs: -7.8 },
  { id: "inspiration", label: "Inspiration", mood: "Upbeat", artist: "AtlasAudio", duration: 188.0, lufs: -12.5 },
  { id: "corporate-time", label: "Corporate time", mood: "Upbeat", artist: "Folk_Tales", duration: 115.0, lufs: -10.9 },
  { id: "technology", label: "Technology", mood: "Upbeat", artist: "BombinSound", duration: 139.9, lufs: -11.8 },
  { id: "bright-start", label: "Bright start", mood: "Upbeat", artist: "KornevMusic", duration: 122.0, lufs: -11.6 },
  { id: "pulse", label: "Pulse", mood: "Upbeat", artist: "KornevMusic", duration: 91.5, lufs: -10.1 },
  { id: "digital-technology", label: "Digital technology", mood: "Calm", artist: "AtlasAudio", duration: 156.0, lufs: -10.2 },
  { id: "corporate-ambient", label: "Corporate ambient", mood: "Calm", artist: "AtlasAudio", duration: 86.0, lufs: -16.1 },
  { id: "medical-tech", label: "Medical tech", mood: "Calm", artist: "Kulakovka", duration: 151.4, lufs: -11.8 },
  { id: "soft-focus", label: "Soft focus", mood: "Calm", artist: "PaulYudin", duration: 157.5, lufs: -11.5 },
  { id: "calm-drive", label: "Calm drive", mood: "Calm", artist: "PaulYudin", duration: 127.2, lufs: -11.7 },
  { id: "traveling", label: "Traveling", mood: "Playful", artist: "BombinSound", duration: 130.2, lufs: -8.1 },
  { id: "down-under", label: "Down under", mood: "Playful", artist: "BombinSound", duration: 141.7, lufs: -10.3 },
  { id: "interview", label: "Interview", mood: "Inspiring", artist: "Kulakovka", duration: 153.1, lufs: -13.2 },
  { id: "off", label: "Off" },
];
/** One of the user's tracks (a UserTrack id). Shape only: the render CLI can't see the library. */
export const USER_TRACK = /^u-[A-Za-z0-9-]{1,64}$/;
export const isUserTrack = (m: Music): m is `u-${string}` => m.startsWith("u-");
/** A valid `music` option: a TRACKS id or a user track's id. */
export const isMusic = (v: unknown): v is Music => TRACKS.some((t) => t.id === v) || (typeof v === "string" && USER_TRACK.test(v));

/** One composer pill per key, in tab order. */
export const OPTION_KEYS: OptionKey[] = ["voice", "music", "captions", "length", "format", "fps", "autoZoom", "frame"];

/** The chrome around the app in the video (Tools › Video › Frame). */
export const FRAMES: { id: Frame; label: string; description: string }[] = [
  { id: "none", label: "None", description: "Your app fills the video, with nothing around it." },
  { id: "browser", label: "Browser", description: "A browser window with traffic lights and an address bar." },
  { id: "window", label: "App window", description: "A desktop window with a title bar and no address bar." },
  { id: "laptop", label: "Laptop", description: "Your app on a laptop screen. Needs a wide video." },
];
/** What a demo of each style starts on, and what options saved without a `frame` mean. A user style's skill draws no
 *  frame: none (frameOf). */
export const DEFAULT_FRAME: Record<BuiltinStyle, Frame> = { walkthrough: "none", polished: "browser", launch: "none", spotlight: "none", neon: "none", airy: "none", aurora: "none", halo: "none", kinetic: "none", sky: "none" };
export const frameOf = (o: Pick<Options, "frame">, style: Style): Frame => o.frame ?? (isUserStyle(style) ? "none" : DEFAULT_FRAME[style]);
/** The laptop needs a wide video: it is off in 9:16. */
export const frameFits = (frame: Frame, format: VideoFormat) => !(frame === "laptop" && format === "9:16");

/** Text, a yellow Length or Frame (both change the page) or no version yet: the agent makes the next version. Otherwise
 *  the latest is rendered again with the new options. */
export const runKind = (hasVersion: boolean, text: string, changed: OptionKey[]) => (hasVersion && !text && !changed.includes("length") && !changed.includes("frame") ? "render" : "make");

export const FORMATS: VideoFormat[] = ["16:9", "9:16", "1:1"];
/** Output size per format. */
export const SIZES: Record<VideoFormat, [number, number]> = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] };
/** Render frame rates. */
export const FPS_RATES: Fps[] = [30, 60];
/** Length presets (null = Auto); a custom length is whole seconds in LENGTH_MIN–LENGTH_MAX. */
export const LENGTHS: (number | null)[] = [null, 15, 30, 60, 90];
export const LENGTH_MIN = 5;
export const LENGTH_MAX = 300;

export const CAPTION_PRESETS: CaptionPreset[] = ["minimal", "bold", "boxed", "glass", "highlight", "outline", "editorial", "loud", "soft", "terminal", "custom"];

export const DEFAULT_OPTIONS: Options = {
  voice: "ava",
  music: "advertising-marketing",
  captions: true,
  captionPreset: "minimal",
  captionFont: "sans",
  captionWeight: 500,
  captionCase: "normal",
  captionFill: "none",
  captionFillColor: "#000000",
  captionFillOpacity: 60,
  captionSize: 28,
  captionPosition: "bottom",
  captionX: 0,
  captionY: 0,
  captionColor: "#ffffff",
  length: null,
  format: "16:9",
  fps: 30,
  autoZoom: true,
};

export const voiceName = (v: Voice) => VOICES.find((x) => x.id === v)?.name ?? "Off";
export const trackLabel = (m: Music) => TRACKS.find((x) => x.id === m)?.label ?? "Off";

/** The render steps a progress card lists for these options, in order. */
export function renderSteps(o: Options): string[] {
  return [
    "Recording",
    ...(o.captions ? ["Adding captions"] : []),
    ...(o.voice !== "off" ? [`Adding the voice (${voiceName(o.voice)})`] : []),
    // A user track has no name here: the render child can't know it.
    ...(o.music !== "off" ? [isUserTrack(o.music) ? "Adding music" : `Adding music (${trackLabel(o.music)})`] : []),
  ];
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Validates options from the renderer (they reach argv, job.json and the render page). Throws on a bad value. */
export function checkOptions(v: unknown): Options {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const bad = (key: string) => {
    throw new Error(`Invalid option ${key}`);
  };
  const oneOf = (key: string, list: readonly unknown[]) => list.includes(o[key]) || bad(key);
  const num = (key: string, min: number, max: number) => (typeof o[key] === "number" && Number.isFinite(o[key]) && (o[key] as number) >= min && (o[key] as number) <= max) || bad(key);
  oneOf("voice", VOICES.map((x) => x.id));
  if (!isMusic(o.music)) bad("music");
  oneOf("format", FORMATS);
  oneOf("fps", FPS_RATES);
  oneOf("autoZoom", [true, false]);
  oneOf("captions", [true, false]);
  oneOf("captionPreset", CAPTION_PRESETS);
  oneOf("captionFont", ["sans", "serif", "mono", "rounded", "condensed"]);
  oneOf("captionWeight", [400, 500, 600, 700, 800]);
  oneOf("captionCase", ["normal", "upper"]);
  oneOf("captionFill", ["none", "solid", "glass", "highlight", "outline"]);
  oneOf("captionPosition", ["top", "middle", "bottom"]);
  for (const key of ["captionColor", "captionFillColor"]) if (typeof o[key] !== "string" || !HEX.test(o[key] as string)) bad(key);
  num("captionFillOpacity", 0, 100);
  num("captionSize", 10, 96);
  num("captionX", -50, 50);
  num("captionY", -50, 50);
  if (o.length !== null && !(Number.isInteger(o.length) && (o.length as number) >= LENGTH_MIN && (o.length as number) <= LENGTH_MAX)) bad("length");
  // `frame` may be missing (options saved before frames existed). It isn't in DEFAULT_OPTIONS, so it goes on by hand.
  if (o.frame !== undefined) oneOf("frame", FRAMES.map((x) => x.id));
  // Only known keys go on.
  return { ...Object.fromEntries(Object.keys(DEFAULT_OPTIONS).map((k) => [k, o[k]])), ...(o.frame !== undefined ? { frame: o.frame } : {}) } as Options;
}
