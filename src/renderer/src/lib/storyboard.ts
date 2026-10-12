// Storyboard model. Every scene carries its effects, plus the values Replix
// picked (`defaults`) so the UI can show "Set by Replix" and reset a scene.
// Scenes film views: the screens Claude Code transcribed during analysis.
import type { Analysis, ProductView, Scene, SceneCore, SceneFx } from "@shared/types";

export const uid = () => Math.random().toString(36).slice(2, 10);
export const clampDuration = (s: number) => Math.min(20, Math.max(3, Math.round(s)));

export const makeScene = (d: SceneCore): Scene => {
  const core: SceneCore = { ...d, fx: { ...d.fx } };
  return { ...core, id: uid(), defaults: structuredClone(core), touched: [] };
};

/** The view a scene films (falls back to the first one). */
export const viewOf = (a: Pick<Analysis, "views"> | null | undefined, id: string): ProductView | undefined => a?.views.find((v) => v.id === id) ?? a?.views[0];

/** "New task button": a target's label inside its view. */
export const targetLabel = (view: ProductView | undefined, id: string) => view?.targets.find((t) => t.id === id)?.label ?? view?.targets[0]?.label ?? id;

const fillers = new Set(["a", "an", "the", "to", "of", "and", "or", "in", "on", "for", "with", "at", "by", "from", "into"]);

/** Up to five words, first letter capitalised, never ending on "a", "the"… */
export function shortTitle(text: string) {
  const words = text.trim().replace(/[.!?,;:]+$/, "").split(/\s+/).filter(Boolean).slice(0, 5);
  while (words.length > 1 && fillers.has(words[words.length - 1].toLowerCase())) words.pop();
  const t = words.join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const addedFx = (view: ProductView): SceneFx => ({
  zoom: "gentle",
  focusMode: "auto",
  target: view.defaultTarget,
  cursor: true,
  click: "ripple",
  highlight: true,
  callout: false,
  calloutText: "",
  calloutPos: "auto",
  transition: "fade",
  speed: 1,
});

/** "Pick a screen": a scene on a chosen view, narrated with the view's own line. */
export function sceneFromScreen(view: ProductView, text: string): Scene {
  return makeScene({ title: text.trim() ? shortTitle(text) : view.name, duration: 8, screen: view.id, narration: view.line, fx: addedFx(view) });
}

export const totalDuration = (scenes: Pick<Scene, "duration">[]) => scenes.reduce((t, s) => t + s.duration, 0);

/** Shortens (or stretches) every scene in proportion so they add up to `seconds`, in whole seconds. */
export function fitToSeconds(scenes: Scene[], seconds: number): Scene[] {
  const total = totalDuration(scenes);
  const exact = scenes.map((s) => (s.duration / total) * seconds);
  const whole = exact.map((d) => Math.max(1, Math.floor(d)));
  // Largest remainders get the leftover seconds.
  let left = seconds - whole.reduce((a, b) => a + b, 0);
  const order = exact.map((d, i) => [d - Math.floor(d), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) whole[order[k][1]]++;
  return scenes.map((s, i) => ({ ...s, duration: whole[i] }));
}

/** m:ss, used everywhere a time is shown. */
export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Which scene is playing at time t, and how far into it. */
export function sceneAt(scenes: Scene[], t: number) {
  let start = 0;
  for (let i = 0; i < scenes.length; i++) {
    const end = start + scenes[i].duration;
    if (t < end || i === scenes.length - 1) return { index: i, start, local: Math.min(t - start, scenes[i].duration) };
    start = end;
  }
  return { index: 0, start: 0, local: 0 };
}

export const sceneStart = (scenes: Scene[], index: number) => totalDuration(scenes.slice(0, index));
