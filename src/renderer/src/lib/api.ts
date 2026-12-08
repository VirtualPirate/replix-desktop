// The backend (Electron main process, via preload). Use `api` everywhere, never
// `window.replix` directly: outside Electron (the renderer in a plain browser,
// e.g. for screenshots) or before preload implements it, a small dev stub keeps
// the UI running with data in localStorage.
import type { DbChanges, DbSnapshot, ReplixApi } from "@shared/ipc";
import type { UserStyle, UserTrack } from "@shared/types";

const DEV_DB = "replix-dev-db";
const DEV_MUSIC = "replix-dev-music";
const DEV_STYLES = "replix-dev-styles";

function devStub(): ReplixApi {
  const load = (): DbSnapshot => {
    try {
      const s = JSON.parse(localStorage.getItem(DEV_DB) ?? "null") as DbSnapshot | null;
      if (s) return s;
    } catch {
      // Unreadable: start empty.
    }
    return { projects: [], demos: [], settings: { cli: null, codex: null, model: null, effort: null, defaultMusic: null, favoriteStyles: [] } };
  };
  const tracks = (): UserTrack[] => {
    try {
      return JSON.parse(localStorage.getItem(DEV_MUSIC) ?? "[]") as UserTrack[];
    } catch {
      return [];
    }
  };
  const saveTracks = (list: UserTrack[]) => localStorage.setItem(DEV_MUSIC, JSON.stringify(list));
  const styles = (): UserStyle[] => {
    try {
      return JSON.parse(localStorage.getItem(DEV_STYLES) ?? "[]") as UserStyle[];
    } catch {
      return [];
    }
  };
  const saveStyles = (list: UserStyle[]) => localStorage.setItem(DEV_STYLES, JSON.stringify(list));
  const track = (id: string) => tracks().find((t) => t.id === id) ?? Promise.reject(new Error("Invalid track id"));
  const apply = <T extends { id: string }>(rows: T[], c?: { upsert?: T[]; remove?: string[] }) => {
    if (!c) return rows;
    const gone = new Set([...(c.remove ?? []), ...(c.upsert ?? []).map((r) => r.id)]);
    return [...(c.upsert ?? []), ...rows.filter((r) => !gone.has(r.id))];
  };
  const stub: Pick<ReplixApi, "cli" | "db" | "music" | "styles"> & { files: Pick<ReplixApi["files"], "url" | "pathOf"> } = {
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
    // Like main's, in localStorage: the file isn't kept (no preview), its length is read by the browser, its loudness is a guess.
    music: {
      list: async () => tracks(),
      add: async ({ name, data }) => {
        const ext = /\.(mp3|wav|m4a|ogg|flac)$/i.exec(name)?.[1].toLowerCase() as UserTrack["ext"] | undefined;
        const a = new Audio(URL.createObjectURL(new Blob([data])));
        const duration = ext ? await new Promise<number>((done) => ((a.onloadedmetadata = () => done(a.duration)), (a.onerror = () => done(0)))) : 0;
        if (!ext || !(duration > 0)) throw new Error("Couldn't read this file. Use an MP3, WAV, M4A, OGG or FLAC file.");
        const t: UserTrack = { id: `u-${crypto.randomUUID()}`, name: name.replace(/\.[^.]+$/, ""), file: name, ext, duration, lufs: -14, addedAt: Date.now(), removed: false };
        saveTracks([...tracks(), t]);
        return t;
      },
      rename: async (id, name) => {
        const t = { ...(await track(id)), name: name.trim() };
        saveTracks(tracks().map((x) => (x.id === id ? t : x)));
        return t;
      },
      // ponytail: no GC here (it would need the demos); a removed track stays listed as removed.
      remove: async (id) => saveTracks(tracks().map((x) => (x.id === id ? { ...x, removed: true } : x))),
    },
    // Seed DEV_STYLES to show styles in screenshots. ponytail: no video reading or style jobs here; making one fails.
    styles: {
      list: async () => styles(),
      pickVideo: async () => null,
      probe: async () => Promise.reject(new Error("Couldn't read that file as a video. Use an mp4, mov or webm.")),
      create: async () => Promise.reject(new Error("Making a style needs Claude Code.")),
      rename: async (id, { label, short }) => {
        const s = styles().find((x) => x.id === id);
        if (!s) throw new Error("Invalid name");
        const renamed = { ...s, label: label.trim(), short: short.trim() };
        saveStyles(styles().map((x) => (x.id === id ? renamed : x)));
        return renamed;
      },
      remove: async (id) => saveStyles(styles().map((x) => (x.id === id ? { ...x, removed: true } : x))),
    },
    // Seeded paths can be data: or same-origin URLs, so versions show in screenshots.
    files: { url: (path) => path, pathOf: (file) => file.name },
  };
  // ponytail: no jobs here; Send fails with an error card (seed the DB to show later states).
  return stub as ReplixApi;
}

export const api: ReplixApi = window.replix?.db ? window.replix : devStub();
