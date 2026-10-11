// Storyboard model and mock generation. Every scene carries its effects,
// plus the values Replix picked (`defaults`) so the UI can show
// "Set by Replix" and reset a scene.
import type { Scene, SceneCore, SceneFx } from "@shared/types";
import { defaultTarget, mockName, type MockKind } from "./taskly";

export const uid = () => Math.random().toString(36).slice(2, 10);
export const clampDuration = (s: number) => Math.min(20, Math.max(3, Math.round(s)));

function fx(screen: string, patch: Partial<SceneFx> = {}): SceneFx {
  return {
    zoom: "off",
    focusMode: "auto",
    target: defaultTarget[screen],
    cursor: false,
    click: "none",
    highlight: false,
    callout: false,
    calloutText: "",
    calloutPos: "auto",
    transition: "fade",
    speed: 1,
    ...patch,
  };
}

type Draft = SceneCore;

const tour: Draft[] = [
  { title: "Open on the dashboard", duration: 8, screen: "dashboard", narration: "This is Taskly. Everything your team is working on, in one calm view.", fx: fx("dashboard", { zoom: "gentle", transition: "fade" }) },
  { title: "Jump into a project", duration: 10, screen: "board", narration: "Every project gets a board, so progress is visible without a meeting.", fx: fx("board", { zoom: "strong", cursor: true, click: "ripple", highlight: true, transition: "slide" }) },
  { title: "Assign and schedule", duration: 12, screen: "task", narration: "Give each task an owner and a date. Taskly handles the reminders.", fx: fx("task", { zoom: "gentle", cursor: true, click: "ring", callout: true, calloutText: "Assign in one click", transition: "cut" }) },
  { title: "Plan on the timeline", duration: 12, screen: "timeline", narration: "The timeline shows how the next few weeks fit together.", fx: fx("timeline", { cursor: true, click: "ripple", transition: "zoom" }) },
  { title: "Start a new project", duration: 8, screen: "new-project", narration: "New work starts from a template in a couple of clicks.", fx: fx("new-project", { zoom: "gentle", cursor: true, click: "ripple", highlight: true, transition: "fade" }) },
  { title: "Close on reports", duration: 10, screen: "reports", narration: "Taskly. Project management for small teams.", fx: fx("reports", { callout: true, calloutText: "Ship with confidence", calloutPos: "bottom", transition: "cut" }) },
];

const howTo: Draft[] = [
  { title: "Start a new project", duration: 7, screen: "new-project", narration: "Creating a project takes a few seconds.", fx: fx("new-project", { zoom: "strong", cursor: true, click: "ripple", highlight: true, transition: "slide" }) },
  { title: "Add the first task", duration: 7, screen: "board", narration: "Add your first task straight from the board.", fx: fx("board", { zoom: "gentle", cursor: true, click: "ring", transition: "fade" }) },
  { title: "Assign it", duration: 6, screen: "task", narration: "Assign it, and your teammate is notified right away.", fx: fx("task", { callout: true, calloutText: "Assign in one click", cursor: true, click: "ripple", transition: "cut" }) },
];

const teaser: Draft[] = [
  { title: "Cold open", duration: 6, screen: "dashboard", narration: "Your team's work, finally in one place.", fx: fx("dashboard", { zoom: "strong", transition: "zoom" }) },
  { title: "Boards in motion", duration: 8, screen: "board", narration: "Boards that move as fast as you do.", fx: fx("board", { zoom: "gentle", cursor: true, click: "ripple", transition: "slide" }) },
  { title: "See the whole plan", duration: 8, screen: "timeline", narration: "See the whole plan, not just today.", fx: fx("timeline", { zoom: "gentle", transition: "fade" }) },
  { title: "Launch card", duration: 8, screen: "reports", narration: "Taskly. Out now.", fx: fx("reports", { callout: true, calloutText: "Try it free", calloutPos: "bottom", transition: "cut" }) },
];

const timeline: Draft[] = [
  { title: "Open the timeline", duration: 10, screen: "timeline", narration: "Sprint planning starts on the timeline.", fx: fx("timeline", { zoom: "gentle", transition: "fade" }) },
  { title: "Spot the overlap", duration: 12, screen: "timeline", narration: "Overlapping work shows up before it becomes a problem.", fx: fx("timeline", { zoom: "strong", cursor: true, click: "ring", highlight: true, transition: "cut" }) },
  { title: "Rebalance the work", duration: 11, screen: "board", narration: "Move a task to whoever has room this week.", fx: fx("board", { cursor: true, click: "ripple", callout: true, calloutText: "Drag to reassign", transition: "slide" }) },
  { title: "Check the report", duration: 12, screen: "reports", narration: "Two minutes later, the sprint is planned.", fx: fx("reports", { zoom: "gentle", transition: "cut" }) },
];

function pickTemplate(prompt: string): Draft[] {
  const p = prompt.toLowerCase();
  if (p.includes("tour")) return tour;
  if (p.includes("teaser") || p.includes("launch")) return teaser;
  if (p.includes("timeline") || p.includes("sprint")) return timeline;
  if (p.includes("how") || p.includes("create a project") || p.includes("create a new")) return howTo;
  return tour;
}

const makeScene = (d: Draft): Scene => {
  const core: SceneCore = { ...d, fx: { ...d.fx } };
  return { ...core, id: uid(), defaults: structuredClone(core), touched: [] };
};

export function generateScenes(prompt: string, targetSeconds: number | null): Scene[] {
  const drafts = pickTemplate(prompt);
  const natural = drafts.reduce((t, d) => t + d.duration, 0);
  const scale = targetSeconds ? targetSeconds / natural : 1;
  return drafts.map((d) => makeScene({ ...d, duration: clampDuration(d.duration * scale) }));
}

const fillers = new Set(["a", "an", "the", "to", "of", "and", "or", "in", "on", "for", "with", "at", "by", "from", "into"]);

/** Up to five words, first letter capitalised, never ending on "a", "the"… */
export function shortTitle(text: string) {
  const words = text.trim().replace(/[.!?,;:]+$/, "").split(/\s+/).filter(Boolean).slice(0, 5);
  while (words.length > 1 && fillers.has(words[words.length - 1].toLowerCase())) words.pop();
  const t = words.join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Keyword → screen, checked in this order.
const screenWords: [RegExp, MockKind][] = [
  [/board|drag|card/, "board"],
  [/task|comment|mention|inbox|assign/, "task"],
  [/timeline|sprint|schedul|overlap/, "timeline"],
  [/report|workload|shipped/, "reports"],
  [/project|template|invite|teammate/, "new-project"],
  [/dashboard|home/, "dashboard"],
];

export function screenFor(text: string): MockKind {
  const t = text.toLowerCase();
  return screenWords.find(([re]) => re.test(t))?.[1] ?? "dashboard";
}

const screenLines: Record<MockKind, string> = {
  dashboard: "The dashboard shows everything due this week in one view.",
  "new-project": "Starting a new project takes a couple of clicks.",
  board: "The board shows where every task stands at a glance.",
  task: "Each task keeps its owner, dates and comments together.",
  timeline: "The timeline shows how the next few weeks fit together.",
  reports: "Reports show what shipped and what slipped this week.",
};

const addedFx = (screen: string) => fx(screen, { zoom: "gentle", cursor: true, click: "ripple", highlight: true });

/** "Describe it": a scene planned from a sentence. */
export function sceneFromDescription(text: string): Scene {
  const title = shortTitle(text);
  const screen = screenFor(text);
  const lower = title.charAt(0).toLowerCase() + title.slice(1);
  return makeScene({ title, duration: 8, screen, narration: `Next, ${lower}, right inside Taskly.`, fx: addedFx(screen) });
}

/** "Pick a screen": a scene on a chosen screen. */
export function sceneFromScreen(screen: string, text: string): Scene {
  return makeScene({ title: text.trim() ? shortTitle(text) : mockName(screen), duration: 8, screen, narration: screenLines[screen as MockKind] ?? "", fx: addedFx(screen) });
}

// "Ask AI for another idea": alternative takes per screen.
const alternatives: Record<MockKind, { title: string; narration: string; fx: Partial<SceneFx> }[]> = {
  dashboard: [
    { title: "Monday morning view", narration: "Monday morning, and you already know what matters this week.", fx: { zoom: "strong", callout: true, calloutText: "Due this week" } },
    { title: "Start with the team", narration: "Start where your team starts: one shared view of the work.", fx: { zoom: "gentle", cursor: true, click: "ring" } },
  ],
  board: [
    { title: "Board at a glance", narration: "One look at the board and you know where the project stands.", fx: { zoom: "gentle", cursor: false } },
    { title: "Drag to done", narration: "Drag a card to Done and everyone sees it.", fx: { zoom: "strong", cursor: true, click: "ripple", highlight: true } },
  ],
  task: [{ title: "Everything on one task", narration: "Comments, files and dates live on the task, not in email.", fx: { zoom: "gentle", callout: true, calloutText: "All in one place" } }],
  timeline: [{ title: "Drag to reschedule", narration: "Plans change. Drag the bar and the dates follow.", fx: { zoom: "strong", cursor: true, click: "ring" } }],
  "new-project": [{ title: "Pick a template", narration: "Pick a board or timeline template and you're ready.", fx: { zoom: "strong", cursor: true, click: "ripple" } }],
  reports: [{ title: "What shipped this week", narration: "Every Friday, Taskly tells you what shipped and what slipped.", fx: { zoom: "gentle", callout: true, calloutText: "Weekly report" } }],
};

export function alternativeFor(scene: Scene): Pick<Scene, "title" | "narration" | "fx"> {
  const pool = alternatives[scene.screen as MockKind] ?? alternatives.dashboard;
  const next = pool.find((a) => a.title !== scene.title) ?? pool[0];
  return { title: next.title, narration: next.narration, fx: { ...scene.fx, ...next.fx } };
}

export const totalDuration = (scenes: Pick<Scene, "duration">[]) => scenes.reduce((t, s) => t + s.duration, 0);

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
