// The SQLite database (<userData>/replix.db) on node:sqlite. Electron-free so
// db.check.ts runs it under plain Node. Schema: ./migrations.ts. Rows are whole JSON objects.
import { rmSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import type { DatabaseSync as Database } from "node:sqlite";
import type { DbChanges, DbSnapshot } from "@shared/ipc";
import type { Demo, UserStyle, UserTrack } from "@shared/types";
import { migrations } from "./migrations";

// Loaded at runtime: the bundler's builtin list (from the build machine's Node) may not know node:sqlite.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");

type Row = Record<string, string>;

let db: Database | null = null;
/** <userData>/projects (next to replix.db): the folders removals delete. */
let files = "";

function conn(): Database {
  if (!db) throw new Error("database is not open");
  return db;
}
function tx<T>(d: Database, fn: () => T): T {
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

/** Runs every migration at index ≥ user_version, each in its own transaction. */
export function migrate(d: Database, list: string[] = migrations): void {
  const current = (d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let i = current; i < list.length; i++) {
    tx(d, () => {
      d.exec(list[i]);
      d.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
}

export function openDb(file: string): void {
  closeDb();
  db = new DatabaseSync(file);
  files = join(dirname(file), "projects");
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;");
  migrate(db);
}

export function closeDb(): void {
  db?.close();
  db = null;
}

export function load(): DbSnapshot {
  const d = conn();
  const rows = (sql: string) => (d.prepare(sql).all() as Row[]).map((r) => JSON.parse(r.data));
  const settings = new Map((d.prepare("SELECT key, value FROM settings").all() as Row[]).map((r) => [r.key, JSON.parse(r.value)]));
  return {
    projects: rows("SELECT data FROM projects ORDER BY rowid"),
    demos: rows("SELECT data FROM demos ORDER BY rowid"),
    settings: {
      cli: settings.get("cli") ?? null,
      codex: settings.get("codex") ?? null,
      model: settings.get("model") ?? null,
      effort: settings.get("effort") ?? null,
      defaultMusic: settings.get("defaultMusic") ?? null,
      favoriteStyles: settings.get("favoriteStyles") ?? [],
    },
  };
}

/* ---------------- the verified email (main writes it: verify:*; not in load(), refused by db:save) ---------------- */

export function verifiedEmail(): string | null {
  const r = conn().prepare("SELECT value FROM settings WHERE key = 'verifiedEmail'").get() as Row | undefined;
  return r ? JSON.parse(r.value) : null;
}

export const setVerifiedEmail = (email: string) =>
  void conn().prepare("INSERT INTO settings (key, value) VALUES ('verifiedEmail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(email));

/* ---------------- music (main writes these rows: music:*) ---------------- */

/** Every track, removed ones too, in the order they were added. */
export const listMusic = (): UserTrack[] => (conn().prepare("SELECT data FROM music ORDER BY rowid").all() as Row[]).map((r) => JSON.parse(r.data));

export function getMusic(id: string): UserTrack | null {
  const r = conn().prepare("SELECT data FROM music WHERE id = ?").get(id) as Row | undefined;
  return r ? JSON.parse(r.data) : null;
}

export const putMusic = (t: UserTrack) => void conn().prepare("INSERT INTO music (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(t.id, JSON.stringify(t));

/** Deletes the rows of removed tracks no demo picks (its options.music) and returns them: their files go next. */
export function dropUnusedMusic(): UserTrack[] {
  const rows = conn()
    .prepare("DELETE FROM music WHERE json_extract(data, '$.removed') AND NOT EXISTS (SELECT 1 FROM demos WHERE json_extract(demos.data, '$.options.music') = music.id) RETURNING data")
    .all() as Row[];
  return rows.map((r) => JSON.parse(r.data));
}

/* ---------------- styles (main writes these rows: styles:*, style jobs) ---------------- */

/** Every style, removed ones too, in the order made. */
export const listStyles = (): UserStyle[] => (conn().prepare("SELECT data FROM styles ORDER BY rowid").all() as Row[]).map((r) => JSON.parse(r.data));

export function getStyle(id: string): UserStyle | null {
  const r = conn().prepare("SELECT data FROM styles WHERE id = ?").get(id) as Row | undefined;
  return r ? JSON.parse(r.data) : null;
}

export const putStyle = (s: UserStyle) => void conn().prepare("INSERT INTO styles (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(s.id, JSON.stringify(s));

/** Deletes the rows of removed styles no demo uses (its style) and returns them: their folders go next. */
export function dropUnusedStyles(): UserStyle[] {
  const rows = conn()
    .prepare("DELETE FROM styles WHERE json_extract(data, '$.removed') AND NOT EXISTS (SELECT 1 FROM demos WHERE json_extract(demos.data, '$.style') = styles.id) RETURNING data")
    .all() as Row[];
  return rows.map((r) => JSON.parse(r.data));
}

/** A demo's folder, and the folders its versions' files are in (a duplicate's point at the original's). */
function demoDirs(demo: Demo): string[] {
  const dirs = [join(files, demo.projectId, "demos", demo.id)];
  for (const v of demo.versions) {
    const m = /^([\w-]+)\/demos\/([\w-]+)\//.exec(relative(files, String(v.video)));
    if (m) dirs.push(join(files, m[1], "demos", m[2]));
  }
  return dirs;
}

/** Applies a batch from the renderer in one transaction, then deletes the files of removed demos and projects. */
export function save(changes: DbChanges): void {
  const d = conn();
  const dirs: string[] = [];
  tx(d, () => {
    // ON CONFLICT DO UPDATE, never INSERT OR REPLACE: REPLACE deletes the row first and would cascade.
    for (const p of changes.projects?.upsert ?? [])
      d.prepare("INSERT INTO projects (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(p.id, JSON.stringify(p));
    for (const x of changes.demos?.upsert ?? [])
      d.prepare("INSERT INTO demos (id, project_id, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET project_id = excluded.project_id, data = excluded.data").run(x.id, x.projectId, JSON.stringify(x));
    const removed = (rows: unknown[]) => rows.forEach((r) => dirs.push(...demoDirs(JSON.parse((r as Row).data))));
    for (const id of changes.demos?.remove ?? []) removed(d.prepare("DELETE FROM demos WHERE id = ? RETURNING data").all(id));
    for (const id of changes.projects?.remove ?? []) {
      removed(d.prepare("DELETE FROM demos WHERE project_id = ? RETURNING data").all(id));
      d.prepare("DELETE FROM projects WHERE id = ?").run(id);
      dirs.push(join(files, id));
    }
    for (const [key, value] of Object.entries(changes.settings ?? {}))
      if (value !== undefined) d.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
  });
  // A deleted project's folder goes too, also when it was kept earlier for a duplicate that is now gone.
  const project = d.prepare("SELECT 1 FROM projects WHERE id = ?");
  for (const dir of [...dirs]) {
    const id = relative(files, dir).split(sep)[0];
    if (!project.get(id)) dirs.push(join(files, id));
  }
  // Kept while a remaining demo (a duplicate) still uses files in it.
  const used = d.prepare("SELECT 1 FROM demos WHERE instr(data, ?) > 0");
  for (const dir of new Set(dirs)) if (!used.get(JSON.stringify(`${dir}/`).slice(1, -1))) rmSync(dir, { recursive: true, force: true });
}
