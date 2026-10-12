// The SQLite database (<userData>/replix.db) on node:sqlite. Electron-free so
// db.check.ts runs it under plain Node. Schema: ./migrations.ts.
import type { DatabaseSync as Database, StatementSync } from "node:sqlite";
import type { DbChanges, DbSnapshot } from "@shared/ipc";
import type { Demo, Project } from "@shared/types";
import { migrations } from "./migrations";

// Loaded at runtime: the bundler's builtin list (from the build machine's Node) may not know node:sqlite.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

let db: Database | null = null;
const stmts = new Map<string, StatementSync>();

function conn(): Database {
  if (!db) throw new Error("database is not open");
  return db;
}
function st(sql: string): StatementSync {
  let s = stmts.get(sql);
  if (!s) stmts.set(sql, (s = conn().prepare(sql)));
  return s;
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
  const current = (d.prepare("PRAGMA user_version").get() as Row).user_version as number;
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
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;");
  migrate(db);
}

export function closeDb(): void {
  stmts.clear();
  db?.close();
  db = null;
}

/* ---------------- row mapping ---------------- */

const projectRow = (p: Project) => ({
  id: p.id,
  name: p.name,
  folder: p.folder,
  archived: p.archived ? 1 : 0,
  created_at: p.createdAt,
  updated_at: p.updatedAt,
});
const projectOf = (r: Row): Project => ({
  id: r.id,
  name: r.name,
  folder: r.folder,
  archived: !!r.archived,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const demoRow = (d: Demo) => ({
  id: d.id,
  project_id: d.projectId,
  name: d.name,
  model: d.model,
  tab: d.tab,
  options: JSON.stringify(d.options),
  changed: JSON.stringify(d.changed),
  chat: JSON.stringify(d.chat),
  versions: JSON.stringify(d.versions),
  created_at: d.createdAt,
  updated_at: d.updatedAt,
});
const demoOf = (r: Row): Demo => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  model: r.model,
  tab: r.tab,
  options: JSON.parse(r.options),
  changed: JSON.parse(r.changed),
  chat: JSON.parse(r.chat),
  versions: JSON.parse(r.versions),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const upsertSql = (table: string, row: object, key: string) => {
  const cols = Object.keys(row);
  // ON CONFLICT DO UPDATE, never INSERT OR REPLACE: REPLACE deletes the row first and would cascade.
  return `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => `:${c}`).join(", ")}) ON CONFLICT(${key}) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}`;
};
const upsert = (table: string, row: Row, key: string) => st(upsertSql(table, row, key)).run(row);

/* ---------------- API ---------------- */

export function load(): DbSnapshot {
  const settings = new Map((st("SELECT key, value FROM settings").all() as Row[]).map((r) => [r.key, JSON.parse(r.value)]));
  return {
    projects: (st("SELECT * FROM projects ORDER BY created_at, id").all() as Row[]).map(projectOf),
    demos: (st("SELECT * FROM demos ORDER BY created_at, id").all() as Row[]).map(demoOf),
    settings: { cli: settings.get("cli") ?? null, model: settings.get("model") ?? null },
  };
}

/** Applies a batch from the renderer in one transaction. */
export function save(changes: DbChanges): void {
  tx(conn(), () => {
    for (const p of changes.projects?.upsert ?? []) upsert("projects", projectRow(p), "id");
    for (const d of changes.demos?.upsert ?? []) upsert("demos", demoRow(d), "id");
    for (const id of changes.demos?.remove ?? []) st("DELETE FROM demos WHERE id = ?").run(id);
    for (const id of changes.projects?.remove ?? []) st("DELETE FROM projects WHERE id = ?").run(id);
    for (const [key, value] of Object.entries(changes.settings ?? {})) {
      if (value !== undefined) upsert("settings", { key, value: JSON.stringify(value) }, "key");
    }
  });
}
