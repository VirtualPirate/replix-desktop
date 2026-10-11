// "Keep it up to date": watches a demo's project folder and reports changes that affect a scene's view.
import { watch as fsWatch, readdirSync, type FSWatcher } from "node:fs";
import { join } from "node:path";
import type { WatchChange, WatchInput } from "@shared/ipc";
import { HEAVY_DIRS } from "./files";

type Watching = { input: WatchInput; watchers: FSWatcher[]; changed: Set<string>; timer?: NodeJS.Timeout };
const watching = new Map<string, Watching>();
const DEBOUNCE_MS = 2000;

const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
const ignored = (rel: string) => rel.split("/").some((seg) => seg.startsWith(".") || HEAVY_DIRS.has(seg));

/** Which scene the changed files affect: the first scene whose view was transcribed from one of them. */
export function affected(input: Pick<WatchInput, "sceneViews" | "views">, files: string[]): { sceneIndex: number; viewId: string; files: string[] } | null {
  for (let sceneIndex = 0; sceneIndex < input.sceneViews.length; sceneIndex++) {
    const view = input.views.find((v) => v.id === input.sceneViews[sceneIndex]);
    const sources = (view?.sourceFiles ?? []).map(norm).filter(Boolean);
    const hits = files.filter((f) => sources.some((s) => f === s || f.startsWith(`${s}/`)));
    if (view && hits.length) return { sceneIndex, viewId: view.id, files: hits };
  }
  return null;
}

export function setWatch(input: WatchInput, emit: (c: WatchChange) => void): void {
  stop(input.demoId);
  if (!input.on) return;
  const w: Watching = { input, watchers: [], changed: new Set() };
  watching.set(input.demoId, w);

  const onChange = (prefix: string) => (_event: string, filename: string | Buffer | null) => {
    if (!filename) return;
    const rel = norm(prefix + filename.toString());
    if (ignored(rel)) return;
    w.changed.add(rel);
    clearTimeout(w.timer);
    w.timer = setTimeout(() => {
      const files = [...w.changed];
      w.changed.clear();
      const hit = affected(w.input, files);
      if (hit) emit({ demoId: input.demoId, ...hit });
      emit({ demoId: input.demoId, checkedAt: Date.now() });
    }, DEBOUNCE_MS);
  };
  const add = (dir: string, recursive: boolean, prefix: string) => {
    try {
      const watcher = fsWatch(dir, { recursive, persistent: false }, onChange(prefix));
      watcher.on("error", () => watcher.close());
      w.watchers.push(watcher);
    } catch {
      // ENOSPC (inotify limit) or a vanished dir: that part isn't watched
    }
  };
  // Top-level files, plus each top-level dir recursively, so the root node_modules/.git are never walked.
  // ponytail: a top-level dir created after watching starts isn't watched until watch.set runs again.
  add(input.folder, false, "");
  try {
    for (const e of readdirSync(input.folder, { withFileTypes: true })) {
      if (e.isDirectory() && !ignored(e.name)) add(join(input.folder, e.name), true, `${e.name}/`);
    }
  } catch {
    // folder gone: nothing to watch
  }
  emit({ demoId: input.demoId, checkedAt: Date.now() });
}

function stop(demoId: string): void {
  const w = watching.get(demoId);
  if (!w) return;
  clearTimeout(w.timer);
  for (const watcher of w.watchers) watcher.close();
  watching.delete(demoId);
}

export function stopAllWatchers(): void {
  for (const id of [...watching.keys()]) stop(id);
}
