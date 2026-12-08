// Keeps the SQLite database (main process) in step with the store: loads it on
// launch, then sends every project/demo whose object changed (store updates are
// immutable, so a new reference = a changed row), debounced. The user's tracks
// and styles load here too (main saves those itself). Pure on purpose (no runtime imports)
// so db-sync.check.mjs can run it in plain Node.
import type { DbChanges, ReplixApi } from "@shared/ipc";
import type { Demo, Options } from "@shared/types";
import type { useStore } from "./store";

type Store = typeof useStore;
type Saved = Pick<ReturnType<Store["getState"]>, "projects" | "demos" | "cli" | "codex" | "model" | "effort" | "defaultMusic" | "favoriteStyles">;

const DEBOUNCE_MS = 300;

/** Rows that are new or changed (by reference) and ids that disappeared. */
function diffRows<T extends { id: string }>(prev: T[], next: T[]) {
  const before = new Set(prev);
  const ids = new Set(next.map((r) => r.id));
  const upsert = next.filter((r) => !before.has(r));
  const remove = prev.filter((r) => !ids.has(r.id)).map((r) => r.id);
  return upsert.length || remove.length ? { upsert, remove } : undefined;
}

export function changesBetween(prev: Saved, next: Saved): DbChanges | null {
  const changes: DbChanges = {};
  const projects = diffRows(prev.projects, next.projects);
  const demos = diffRows(prev.demos, next.demos);
  if (projects) changes.projects = projects;
  if (demos) changes.demos = demos;
  if (prev.cli !== next.cli || prev.codex !== next.codex || prev.model !== next.model || prev.effort !== next.effort || prev.defaultMusic !== next.defaultMusic || prev.favoriteStyles !== next.favoriteStyles)
    changes.settings = { cli: next.cli, codex: next.codex, model: next.model, effort: next.effort, defaultMusic: next.defaultMusic, favoriteStyles: next.favoriteStyles };
  return Object.keys(changes).length ? changes : null;
}

export async function startDbSync(api: ReplixApi, store: Store) {
  const [db, tracks, userStyles] = await Promise.all([api.db.load(), api.music.list(), api.styles.list()]);
  // Demos saved before effort existed run at High (DEFAULT_EFFORT; this file has no runtime imports); before style
  // existed, every demo was a walkthrough.
  // Options saved before the frame rate existed were rendered at 30 fps (the default for new demos too).
  const fps = <T extends { options: Options }>(x: T): T => (x.options.fps ? x : { ...x, options: { ...x.options, fps: 30 } });
  const demos = db.demos.map(
    (d): Demo =>
      fps({
        ...d,
        effort: d.effort ?? "high",
        style: d.style ?? "walkthrough",
        chat: d.chat.map((m) => ("options" in m ? fps(m) : m)),
        versions: d.versions.map(fps),
      }),
  );
  const { cli, codex, model, effort, defaultMusic = null, favoriteStyles = [] } = db.settings; // none in the dev stub's older data
  store.setState({ projects: db.projects, demos, cli, codex, model, effort, defaultMusic, favoriteStyles, tracks, userStyles, hydrated: true });

  const current = (): Saved => {
    const { projects, demos, cli, codex, model, effort, defaultMusic, favoriteStyles } = store.getState();
    return { projects, demos, cli, codex, model, effort, defaultMusic, favoriteStyles };
  };
  let saved = current();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();

  // One save at a time; `saved` only moves on success, so a failed save is resent with the next change.
  const flush = () =>
    (queue = queue.then(async () => {
      const next = current();
      const changes = changesBetween(saved, next);
      if (!changes) return;
      try {
        await api.db.save(changes);
        saved = next;
      } catch (e) {
        console.error("Saving to the database failed; retrying on the next change.", e);
      }
    }));

  store.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(flush, DEBOUNCE_MS);
  });
  // Quitting: main waits for this save before it closes the DB.
  api.db.onFlush(() => (clearTimeout(timer), flush()));
  // Closing or reloading the window: send what's pending right away (IPC goes out synchronously).
  window.addEventListener("beforeunload", () => {
    clearTimeout(timer);
    const changes = changesBetween(saved, current());
    if (changes) void api.db.save(changes);
  });
}
