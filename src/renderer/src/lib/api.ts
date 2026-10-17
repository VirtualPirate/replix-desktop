// The backend (Electron main process, via preload). Use `api` everywhere, never
// `window.replix` directly: outside Electron (the renderer in a plain browser,
// e.g. for screenshots) or before preload implements it, a small dev stub keeps
// the UI running with data in localStorage.
import type { DbChanges, DbSnapshot, ReplixApi } from "@shared/ipc";

const DEV_DB = "replix-dev-db";

function devStub(): ReplixApi {
  const load = (): DbSnapshot => {
    try {
      const s = JSON.parse(localStorage.getItem(DEV_DB) ?? "null") as DbSnapshot | null;
      if (s) return s;
    } catch {
      // Unreadable: start empty.
    }
    return { projects: [], demos: [], settings: { cli: null, codex: null, model: null, effort: null } };
  };
  const apply = <T extends { id: string }>(rows: T[], c?: { upsert?: T[]; remove?: string[] }) => {
    if (!c) return rows;
    const gone = new Set([...(c.remove ?? []), ...(c.upsert ?? []).map((r) => r.id)]);
    return [...(c.upsert ?? []), ...rows.filter((r) => !gone.has(r.id))];
  };
  const stub: Pick<ReplixApi, "cli" | "db"> & { files: Pick<ReplixApi["files"], "url"> } = {
    // `?cli=missing` in the route shows the "not installed" state, like the prototype; `?codex=missing` only Codex's.
    cli: {
      detect: () =>
        new Promise((done) =>
          setTimeout(() => {
            const none = location.hash.includes("cli=missing");
            done({
              claude: none ? null : { version: "2.1.296", path: "~/.local/bin/claude" },
              codex: none || location.hash.includes("codex=missing") ? null : { version: "0.162.1", path: "~/.local/bin/codex" },
            });
          }, 1200),
        ),
    },
    db: {
      load: async () => load(),
      save: async (c: DbChanges) => {
        const s = load();
        const next: DbSnapshot = { projects: apply(s.projects, c.projects), demos: apply(s.demos, c.demos), settings: { ...s.settings, ...c.settings } };
        localStorage.setItem(DEV_DB, JSON.stringify(next));
      },
      onFlush: () => {},
    },
    // Seeded paths can be data: or same-origin URLs, so versions show in screenshots.
    files: { url: (path) => path },
  };
  // ponytail: no jobs here; Send fails with an error card (seed the DB to show later states).
  return stub as ReplixApi;
}

export const api: ReplixApi = window.replix?.db ? window.replix : devStub();
