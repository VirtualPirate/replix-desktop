// Pure checks and repairs for everything Claude returns, plus the film.json
// helpers. No Electron/Node imports (run by e2e/validate.check.mts).
import type {
  Analysis,
  PromptSuggestion,
  ProductView,
  Scene,
  SceneCore,
  SceneFx,
  TargetBox,
  VideoSettings,
} from "@shared/types";
import type { StoryboardOp } from "@shared/ipc";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const str = (v: unknown, d = ""): string => (typeof v === "string" && v.trim() ? v.trim() : d);
const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const oneOf = <T extends string | number>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const arr = (v: unknown): Any[] => (Array.isArray(v) ? v : []);
const titleCase = (id: string) => id.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export const clampDuration = (s: number) => Math.min(20, Math.max(3, Math.round(s)));

export const PURPOSES = ["Product tour", "Onboarding", "Launch", "Feature update", "Sales"] as const;
const SECONDS = [15, 30, 45, 60, 90];
const ZOOMS = ["off", "gentle", "strong"] as const;
const CLICKS = ["none", "ripple", "ring"] as const;
const TRANSITIONS = ["cut", "fade", "slide", "zoom"] as const;
const CALLOUT_POS = ["auto", "top", "bottom"] as const;
export const VOICE_NAMES: Record<VideoSettings["voice"], string> = { ava: "Ava", leo: "Leo", maya: "Maya", sam: "Sam", upload: "your voiceover", none: "no voice" };

/* ---------------- analysis ---------------- */

export type Snapshot = { html: string; image: string; targets: TargetBox[] };

/**
 * analysis.json (as Claude wrote it) + the snapshots main took → a valid Analysis.
 * Views without a snapshot are dropped, references to dropped things are removed,
 * missing suggestions/ideas are filled in.
 */
export function validateAnalysis(raw: Any, snaps: Record<string, Snapshot>, fileCount: number, folderName: string, now = Date.now()): Analysis {
  const productName = str(raw?.productName, titleCase(folderName));
  const seen = new Set<string>();
  const views: ProductView[] = [];
  for (const v of arr(raw?.views)) {
    const id = str(v?.id);
    const snap = snaps[id];
    if (!snap || seen.has(id)) continue;
    seen.add(id);
    const targets = snap.targets.filter((t) => t.w > 0 && t.h > 0);
    const def = str(v.defaultTarget);
    views.push({
      id,
      name: str(v.name, titleCase(id)),
      path: str(v.path, "/"),
      line: str(v.line),
      html: snap.html,
      image: snap.image,
      targets,
      defaultTarget: targets.some((t) => t.id === def) ? def : (targets[0]?.id ?? ""),
      sourceFiles: arr(v.sourceFiles).filter((f) => typeof f === "string"),
      updatedAt: now,
    });
  }
  // Snapshotted views Claude forgot to list still count.
  for (const [id, snap] of Object.entries(snaps))
    if (!seen.has(id)) views.push({ id, name: titleCase(id), path: "/", line: "", ...snap, defaultTarget: snap.targets[0]?.id ?? "", sourceFiles: [], updatedAt: now });
  if (!views.length) throw new Error("no views");
  const viewIds = new Set(views.map((v) => v.id));

  let screens = arr(raw?.screens)
    .map((s) => ({ id: str(s?.id), name: str(s?.name), path: str(s?.path, "/"), view: str(s?.view) }))
    .filter((s) => s.id && s.name && viewIds.has(s.view));
  screens = screens.filter((s, i) => screens.findIndex((x) => x.id === s.id) === i);
  for (const v of views) if (!screens.some((s) => s.view === v.id)) screens.push({ id: v.id, name: v.name, path: v.path, view: v.id });
  const screenIds = new Set(screens.map((s) => s.id));

  const features = arr(raw?.features)
    .map((f, i) => ({ id: str(f?.id, `f-${i + 1}`), name: str(f?.name), description: str(f?.description), screenId: str(f?.screenId), starred: false, hidden: false }))
    .filter((f) => f.name && screenIds.has(f.screenId));
  const workflows = arr(raw?.workflows)
    .map((w, i) => ({ id: str(w?.id, `w-${i + 1}`), name: str(w?.name), steps: Math.max(1, Math.round(num(w?.steps, 3))) }))
    .filter((w) => w.name);
  const interactions = arr(raw?.interactions).filter((x) => typeof x === "string" && x.trim());

  const suggestions: PromptSuggestion[] = arr(raw?.suggestions)
    .map((s) => ({
      label: str(s?.label),
      seconds: SECONDS.reduce((best, x) => (Math.abs(x - num(s?.seconds, 60)) < Math.abs(best - num(s?.seconds, 60)) ? x : best), 60),
      purpose: oneOf(s?.purpose, PURPOSES, "Product tour"),
      prompt: str(s?.prompt),
    }))
    .filter((s) => s.label && s.prompt)
    .slice(0, 4);
  const names = views.map((v) => v.name.toLowerCase());
  const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0]);
  const fallback: PromptSuggestion[] = [
    { label: "Full product tour", seconds: 60, purpose: "Product tour", prompt: `A full product tour of ${productName} for new visitors: ${list(names.slice(0, 5))}.` },
    { label: "Launch teaser", seconds: 30, purpose: "Launch", prompt: `A punchy launch teaser for ${productName} with fast cuts across ${list(names.slice(0, 3))}.` },
    { label: `${views[0].name} walkthrough`, seconds: 30, purpose: "Onboarding", prompt: `A short how-to that starts on the ${names[0]} and shows the main thing people do in ${productName}.` },
    { label: "Feature deep dive", seconds: 45, purpose: "Feature update", prompt: `A closer look at ${features[0]?.name.toLowerCase() ?? names[1] ?? names[0]} in ${productName}.` },
  ];
  for (const f of fallback) if (suggestions.length < 4 && !suggestions.some((s) => s.label === f.label)) suggestions.push(f);

  let ideas = arr(raw?.ideas)
    .map((i) => ({ label: str(i?.label), match: arr(i?.match).filter((m) => typeof m === "string" && m.trim()).map((m: string) => m.toLowerCase()) }))
    .filter((i) => i.label && i.match.length);
  if (!ideas.length)
    ideas = [...features.map((f) => f.name), ...workflows.map((w) => w.name)].slice(0, 10).map((label) => ({
      label,
      match: label.toLowerCase().split(/\W+/).filter((w) => w.length > 3).slice(0, 2),
    })).filter((i) => i.match.length);

  const summary = str(raw?.summary).replace(/[.\s]+$/, "");
  return {
    productName,
    summary: summary && /^[A-Z][a-z]/.test(summary) ? summary[0].toLowerCase() + summary.slice(1) : summary,
    framework: str(raw?.framework, "web app"),
    fileCount: fileCount || Math.round(num(raw?.fileCount, 0)),
    hasLogin: raw?.hasLogin === true,
    views,
    screens,
    features,
    workflows,
    interactions,
    suggestions,
    ideas,
  };
}

/* ---------------- scenes ---------------- */

const viewOf = (a: Analysis, id: unknown) => a.views.find((v) => v.id === id);

export function repairFx(raw: Any, view: ProductView): SceneFx {
  const target = str(raw?.target);
  const calloutText = str(raw?.calloutText).slice(0, 40);
  return {
    zoom: oneOf(raw?.zoom, ZOOMS, "off"),
    focusMode: raw?.focusMode === "manual" ? "manual" : "auto",
    target: view.targets.some((t) => t.id === target) ? target : view.defaultTarget,
    cursor: raw?.cursor === true,
    click: oneOf(raw?.click, CLICKS, "none"),
    highlight: raw?.highlight === true,
    callout: raw?.callout === true && !!calloutText,
    calloutText,
    calloutPos: oneOf(raw?.calloutPos, CALLOUT_POS, "auto"),
    transition: oneOf(raw?.transition, TRANSITIONS, "fade"),
    speed: Math.min(2, Math.max(0.5, num(raw?.speed, 1))),
  };
}

export function repairScene(raw: Any, a: Analysis): SceneCore {
  const view = viewOf(a, raw?.screen) ?? a.views[0];
  return {
    title: str(raw?.title, view.name).slice(0, 60),
    duration: clampDuration(num(raw?.duration, 8)),
    narration: str(raw?.narration, view.line),
    screen: view.id,
    fx: repairFx(raw?.fx, view),
  };
}

/** Scale durations so they sum to `seconds` (each 3–20), like the prototype's generateScenes. */
export function fitDurations(scenes: SceneCore[], seconds: number | null): SceneCore[] {
  if (!seconds || !scenes.length) return scenes;
  const natural = scenes.reduce((t, s) => t + s.duration, 0);
  const out = scenes.map((s) => ({ ...s, duration: clampDuration((s.duration * seconds) / natural) }));
  // Nudge one second at a time toward the target, longest/shortest first, within the clamps.
  for (let guard = 0; guard < 200; guard++) {
    const diff = seconds - out.reduce((t, s) => t + s.duration, 0);
    if (!diff) break;
    const order = out.map((s, i) => i).filter((i) => (diff > 0 ? out[i].duration < 20 : out[i].duration > 3));
    if (!order.length) break;
    order.sort((x, y) => (diff > 0 ? out[x].duration - out[y].duration : out[y].duration - out[x].duration));
    out[order[0]].duration += Math.sign(diff);
  }
  return out;
}

export function repairScenes(raw: unknown, a: Analysis, seconds: number | null): SceneCore[] {
  let scenes = arr(raw).slice(0, 12).map((s) => repairScene(s, a));
  if (!scenes.length) scenes = a.views.slice(0, 5).map((v) => repairScene({ screen: v.id, title: v.name, narration: v.line, fx: { zoom: "gentle", cursor: true, click: "ripple" } }, a));
  return fitDurations(scenes, seconds);
}

/* ---------------- chat ---------------- */

const SETTING_RULES: Record<string, (v: unknown) => boolean> = {
  voice: (v) => ["ava", "leo", "maya", "sam", "none"].includes(v as string),
  speed: (v) => ["0.8", "1", "1.2"].includes(v as string),
  tone: (v) => ["professional", "friendly", "energetic"].includes(v as string),
  music: (v) => ["soft-focus", "bright-start", "calm-drive", "pulse", "none"].includes(v as string),
  musicVolume: (v) => typeof v === "number" && v >= 0 && v <= 100,
  narrationVolume: (v) => typeof v === "number" && v >= 0 && v <= 100,
  duckMusic: (v) => typeof v === "boolean",
  soundEffects: (v) => ["auto", "manual", "off"].includes(v as string),
  captions: (v) => typeof v === "boolean",
  captionPreset: (v) => ["minimal", "bold", "boxed", "glass", "custom"].includes(v as string),
  captionFont: (v) => ["sans", "serif", "mono", "rounded", "condensed"].includes(v as string),
  captionWeight: (v) => [400, 500, 600, 700, 800].includes(v as number),
  captionCase: (v) => ["normal", "upper"].includes(v as string),
  captionFill: (v) => ["none", "solid", "glass", "highlight", "outline"].includes(v as string),
  captionFillColor: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
  captionFillOpacity: (v) => typeof v === "number" && v >= 0 && v <= 100,
  captionSize: (v) => typeof v === "number" && v >= 20 && v <= 48,
  captionPosition: (v) => ["top", "middle", "bottom"].includes(v as string),
  captionX: (v) => typeof v === "number" && v >= -40 && v <= 40,
  captionY: (v) => typeof v === "number" && v >= -40 && v <= 40,
  captionColor: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
  brand: (v) => ["default", "none"].includes(v as string),
};

function fxPatch(raw: Any, view: ProductView): Partial<SceneFx> {
  const full = repairFx({ ...raw, calloutText: raw?.calloutText ?? "x" }, view);
  const out: Partial<SceneFx> = {};
  for (const k of Object.keys(raw ?? {}) as (keyof SceneFx)[]) {
    if (!Object.hasOwn(full, k)) continue;
    if (k === "target" && !view.targets.some((t) => t.id === raw.target)) continue;
    if (k === "calloutText") out.calloutText = str(raw.calloutText).slice(0, 40);
    else (out as Any)[k] = full[k];
  }
  return out;
}

/** Keep only ops that make sense for these scenes and views (applied in order, like the renderer does). */
export function validateOps(raw: unknown, scenes: Pick<Scene, "screen" | "duration">[], a: Analysis, phase: string): StoryboardOp[] {
  const editable = phase === "storyboard" || phase === "done";
  const work = scenes.map((s) => s.screen);
  const ops: StoryboardOp[] = [];
  const at = (i: unknown, len = work.length) => typeof i === "number" && Number.isInteger(i) && i >= 0 && i < len;
  for (const op of arr(raw)) {
    if (op?.op === "createVideo") {
      if (editable && !ops.some((o) => o.op === "createVideo")) ops.push({ op: "createVideo" });
      continue;
    }
    if (!editable) continue;
    if (op?.op === "updateScene" && at(op.index)) {
      const p = op.patch ?? {};
      const patch: Extract<StoryboardOp, { op: "updateScene" }>["patch"] = {};
      if (str(p.title)) patch.title = str(p.title).slice(0, 60);
      if (str(p.narration)) patch.narration = str(p.narration);
      if (typeof p.duration === "number") patch.duration = clampDuration(p.duration);
      const v = viewOf(a, p.screen);
      if (v) patch.screen = v.id;
      if (!Object.keys(patch).length) continue;
      ops.push({ op: "updateScene", index: op.index, patch });
      if (v && v.id !== work[op.index]) ops.push({ op: "updateFx", index: op.index, patch: { target: v.defaultTarget } });
      if (v) work[op.index] = v.id;
    } else if (op?.op === "updateFx" && at(op.index)) {
      const patch = fxPatch(op.patch, viewOf(a, work[op.index]) ?? a.views[0]);
      if (Object.keys(patch).length) ops.push({ op: "updateFx", index: op.index, patch });
    } else if (op?.op === "addScene" && op.scene) {
      const i = typeof op.at === "number" ? Math.max(0, Math.min(work.length, Math.round(op.at))) : work.length;
      const scene = repairScene(op.scene, a);
      ops.push({ op: "addScene", at: i, scene });
      work.splice(i, 0, scene.screen);
    } else if (op?.op === "deleteScene" && at(op.index) && work.length > 1) {
      ops.push({ op: "deleteScene", index: op.index });
      work.splice(op.index, 1);
    } else if (op?.op === "moveScene" && at(op.from) && at(op.to) && op.from !== op.to) {
      ops.push({ op: "moveScene", from: op.from, to: op.to });
      work.splice(op.to, 0, work.splice(op.from, 1)[0]);
    } else if (op?.op === "updateSettings" && op.patch && typeof op.patch === "object") {
      const patch = Object.fromEntries(Object.entries(op.patch).filter(([k, v]) => Object.hasOwn(SETTING_RULES, k) && SETTING_RULES[k](v))) as Partial<VideoSettings>;
      if (Object.keys(patch).length) ops.push({ op: "updateSettings", patch });
    }
  }
  return ops;
}

const MARK = "<ops>";

/** Reply text visible so far: everything before `<ops>`, minus a partial marker at the end. */
export function visibleReply(text: string): string {
  const i = text.indexOf(MARK);
  if (i >= 0) return text.slice(0, i);
  for (let k = MARK.length - 1; k > 0; k--) if (text.endsWith(MARK.slice(0, k))) return text.slice(0, -k);
  return text;
}

export function parseChatReply(text: string): { reply: string; ops: unknown[] } {
  const reply = visibleReply(text).trim();
  const m = text.match(/<ops>([\s\S]*?)(?:<\/ops>|$)/);
  if (!m) return { reply, ops: [] };
  try {
    const ops = JSON.parse(m[1].trim() || "[]");
    return { reply, ops: Array.isArray(ops) ? ops : [] };
  } catch {
    return { reply, ops: [] };
  }
}

/* ---------------- film.json ---------------- */

export type FilmStep = { at: number; do: string; target?: string; view?: string; text?: string; y?: number };
export type FilmScene = { id: string; title: string; duration: number; narration: string; /** Storyboard view id. */ screen: string; /** View filmed: `screen` or a variant of it. */ view: string; fx: Omit<SceneFx, "focusMode"> & { focusMode?: string }; steps?: FilmStep[] };
export type Film = {
  format: string;
  product: { name: string };
  views: Record<string, string>;
  scenes: FilmScene[];
  captions: Record<string, unknown>;
  brand: { mode: VideoSettings["brand"]; name: string; logo: string | null };
  audio: { voice: string | null; speed: number; voiceover: string | null; music: string | null; musicVolume: number; narrationVolume: number; duck: boolean; sfx: "auto" | "off" };
  [k: string]: unknown;
};

/** The settings-derived blocks of film.json. */
export function filmSettings(s: VideoSettings, productName: string): Pick<Film, "captions" | "brand" | "audio"> {
  return {
    captions: {
      captions: s.captions,
      captionPreset: s.captionPreset,
      captionFont: s.captionFont,
      captionWeight: s.captionWeight,
      captionCase: s.captionCase,
      captionFill: s.captionFill,
      captionFillColor: s.captionFillColor,
      captionFillOpacity: s.captionFillOpacity,
      captionSize: s.captionSize,
      captionPosition: s.captionPosition,
      captionX: s.captionX,
      captionY: s.captionY,
      captionColor: s.captionColor,
      subtitles: s.subtitlesSrc ?? null,
    },
    brand: { mode: s.brand, name: productName, logo: s.brand === "upload" ? (s.logoUrl ?? null) : null },
    audio: {
      voice: s.voice === "none" || s.voice === "upload" ? null : s.voice,
      speed: Number(s.speed) || 1,
      voiceover: s.voice === "upload" ? (s.voiceSrc ?? null) : null,
      music: s.music === "none" ? null : s.music === "upload" ? (s.musicSrc ?? null) : s.music,
      musicVolume: s.musicVolume,
      narrationVolume: s.narrationVolume,
      duck: s.duckMusic,
      sfx: s.soundEffects === "off" ? "off" : "auto",
    },
  };
}

const filmScene = (s: Scene | SceneCore, id: string): FilmScene => ({
  id,
  title: s.title,
  duration: s.duration,
  narration: s.narration,
  screen: s.screen,
  view: s.screen,
  fx: { ...s.fx },
});

/** film.json as the storyboard describes it, before Claude adds steps and variants. */
export function baseFilm(scenes: Scene[], settings: VideoSettings, format: string, productName: string, views: Record<string, string>): Film {
  const used = Object.fromEntries(Object.entries(views).filter(([id]) => scenes.some((s) => s.screen === id)));
  return { format, product: { name: productName }, views: used, scenes: scenes.map((s) => filmScene(s, s.id)), ...filmSettings(settings, productName) };
}

/**
 * Re-apply the storyboard and settings to a prepared film (render job: teaser, update, other sizes).
 * Scenes are matched by id. A scene on the same screen keeps its prepared view (variant) and steps;
 * one moved to another screen, or a new one, gets a plain shot of that screen.
 */
export function applyEdits(film: Film, scenes: Scene[], settings: VideoSettings, viewPath: (id: string) => string, format = film.format): Film {
  const byId = new Map(film.scenes.map((s) => [s.id, s]));
  const views = { ...film.views };
  const out = scenes.map((s): FilmScene => {
    const prev = byId.get(s.id);
    if (!views[s.screen]) views[s.screen] = viewPath(s.screen);
    const same = prev && (prev.screen ?? prev.view) === s.screen;
    const scene: FilmScene = { ...prev, ...filmScene(s, s.id), view: same ? prev.view : s.screen };
    if (!same || !prev.steps?.length) delete scene.steps;
    return scene;
  });
  return { ...film, format, views, scenes: out, ...filmSettings(settings, film.product?.name ?? "") };
}
