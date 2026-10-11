// Mock timelines for the two "working" phases. Everything is derived from
// elapsed time since the phase started, so chat and canvas stay in sync
// and a refresh resumes where it was.
import { tasklyScreens } from "./taskly";

export const SCREEN_MS = 700;
export const UNDERSTAND_MS = tasklyScreens.length * SCREEN_MS + 900;

export type LogLine = { label: string; state: "done" | "active" | "waiting" };

export function understandingState(elapsed: number, files: number) {
  const screens = Math.min(tasklyScreens.length, Math.floor(elapsed / SCREEN_MS));
  const t = Math.min(1, elapsed / (tasklyScreens.length * SCREEN_MS));
  const features = Math.round(8 * Math.max(0, Math.min(1, (t - 0.25) / 0.75)));
  const workflows = Math.round(6 * Math.max(0, Math.min(1, (t - 0.5) / 0.5)));
  const steps: [string, number][] = [
    ["Connected to Claude Code", 300],
    [`Found ${files} files`, 500],
    ["Detected a Next.js app", 1500],
    [`Found ${tasklyScreens.length} screens`, tasklyScreens.length * SCREEN_MS],
    ["Found 8 features", tasklyScreens.length * SCREEN_MS + 300],
    ["Mapped 6 flows", tasklyScreens.length * SCREEN_MS + 700],
  ];
  const log: LogLine[] = steps.map(([label, at], i) => ({
    label,
    state: elapsed >= at ? "done" : (i === 0 || elapsed >= steps[i - 1][1]) ? "active" : "waiting",
  }));
  return { screens, features, workflows, log, done: elapsed >= UNDERSTAND_MS };
}

export const CREATE_MS = 8000;
const OPEN_MS = 800;
const FILM_END = 5400;

export function creatingState(elapsed: number, scenes: { title: string }[], voice: string) {
  const perScene = (FILM_END - OPEN_MS) / Math.max(1, scenes.length);
  const filmed = Math.max(0, Math.min(scenes.length, Math.floor((elapsed - OPEN_MS) / perScene)));
  const filming = Math.min(scenes.length - 1, filmed);
  const steps: { label: string; from: number; to: number }[] = [
    { label: "Opening Taskly", from: 0, to: OPEN_MS },
    ...scenes.map((s, i) => ({
      label: `Filming scene ${i + 1} of ${scenes.length} · ${s.title}`,
      from: OPEN_MS + i * perScene,
      to: OPEN_MS + (i + 1) * perScene,
    })),
    { label: `Adding narration (${voice})`, from: FILM_END, to: 6300 },
    { label: "Adding music", from: 6300, to: 6900 },
    { label: "Adding captions", from: 6900, to: 7500 },
    { label: "Final touches", from: 7500, to: CREATE_MS },
  ];
  const log: LogLine[] = steps.map((s) => ({ label: s.label, state: elapsed >= s.to ? "done" : elapsed >= s.from ? "active" : "waiting" }));
  return { filmed, filming, log, pct: Math.min(1, elapsed / CREATE_MS), done: elapsed >= CREATE_MS, filmingNow: elapsed >= OPEN_MS && elapsed < FILM_END };
}
