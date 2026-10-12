// The SQLite database (<userData>/replix.db) on node:sqlite. Electron-free so
// db.check.ts runs it under plain Node. Schema: ./migrations.ts.
import type { DatabaseSync as Database, StatementSync } from "node:sqlite";
import type { DbChanges, DbSnapshot, JobInfo } from "@shared/ipc";
import type { Analysis, ChatMessage, Demo, JobStatus, ProjectRecord, Version } from "@shared/types";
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
  // A job still "running" from the last session was killed when the app quit.
  db.prepare("UPDATE jobs SET status = 'cancelled', finished_at = ? WHERE status = 'running'").run(Date.now());
}

export function closeDb(): void {
  stmts.clear();
  db?.close();
  db = null;
}

/* ---------------- row mapping ---------------- */

const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));
const optJson = (v: unknown) => (v == null ? null : JSON.stringify(v));
const parse = (v: unknown) => (v == null ? undefined : JSON.parse(v as string));
const bit = (v: boolean | undefined) => (v === undefined ? null : v ? 1 : 0);
const opt = <T>(v: T | null | undefined) => v ?? null;
const und = <T>(v: T | null) => v ?? undefined;
/** Drops keys whose value is undefined, so absent fields stay absent. */
function def<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

const projectRow = (p: ProjectRecord) => ({
  id: p.id,
  name: p.name,
  app_url: p.appUrl ?? "",
  code: json(p.code),
  analysis: optJson(p.analysis),
  analysis_log: optJson(p.analysisLog),
  login: json(p.login),
  archived: bit(!!p.archived),
  created_at: p.createdAt,
  updated_at: p.updatedAt,
});
const projectOf = (r: Row): ProjectRecord =>
  def({
    id: r.id,
    name: r.name,
    appUrl: r.app_url,
    code: parse(r.code),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    analysis: parse(r.analysis) ?? null,
    analysisLog: parse(r.analysis_log),
    login: parse(r.login),
    archived: !!r.archived,
  });

const demoRow = (d: Demo) => ({
  id: d.id,
  project_id: d.projectId,
  name: d.name,
  named: bit(!!d.named),
  phase: d.phase,
  brief: json(d.brief),
  scenes: json(d.scenes),
  settings: json(d.settings),
  selected_scene_id: opt(d.selectedSceneId),
  tab: d.tab,
  create_started_at: opt(d.createStartedAt),
  needs_update: bit(!!d.needsUpdate),
  version: opt(d.version),
  based_on: opt(d.basedOn),
  ready: bit(d.ready),
  after_create: optJson(d.afterCreate),
  watch: optJson(d.watch),
  created_at: d.createdAt,
  updated_at: d.updatedAt,
});
const demoOf = (r: Row, chat: ChatMessage[], versions: Version[]): Demo =>
  def({
    id: r.id,
    projectId: r.project_id,
    name: r.name,
    named: !!r.named,
    phase: r.phase,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    brief: parse(r.brief),
    scenes: parse(r.scenes),
    chat,
    settings: parse(r.settings),
    selectedSceneId: r.selected_scene_id,
    tab: r.tab,
    createStartedAt: r.create_started_at,
    needsUpdate: !!r.needs_update,
    versions,
    version: r.version,
    basedOn: und(r.based_on),
    ready: r.ready == null ? undefined : !!r.ready,
    afterCreate: parse(r.after_create),
    watch: parse(r.watch),
  });

const messageRow = (demoId: string, m: ChatMessage, seq: number) => ({
  demo_id: demoId,
  seq,
  id: m.id,
  role: m.role,
  text: m.text,
  card: opt(m.card),
  key: opt(m.key),
  retry: opt(m.retry),
});
const messageOf = (r: Row): ChatMessage => def({ id: r.id, role: r.role, text: r.text, card: und(r.card), key: und(r.key), retry: und(r.retry) });

const versionRow = (demoId: string, v: Version) => ({
  demo_id: demoId,
  number: v.number,
  name: opt(v.name),
  scenes: json(v.scenes),
  settings: json(v.settings),
  format: opt(v.format),
  created_at: v.createdAt,
  downloaded_at: opt(v.downloadedAt),
  access: opt(v.access),
  video: opt(v.video),
  thumb: opt(v.thumb),
  duration: opt(v.duration),
  protected: optJson(v.protected),
  sizes: optJson(v.sizes),
});
const versionOf = (r: Row): Version =>
  def({
    number: r.number,
    scenes: parse(r.scenes),
    settings: parse(r.settings),
    format: und(r.format),
    createdAt: r.created_at,
    downloadedAt: und(r.downloaded_at),
    name: und(r.name),
    access: und(r.access),
    video: und(r.video),
    thumb: und(r.thumb),
    duration: und(r.duration),
    protected: parse(r.protected),
    sizes: parse(r.sizes),
  });

const insertSql = (table: string, row: object, conflict?: string) => {
  const cols = Object.keys(row);
  const sql = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => `:${c}`).join(", ")})`;
  // ON CONFLICT DO UPDATE, never INSERT OR REPLACE: REPLACE deletes the row first and would cascade.
  return conflict ? `${sql} ON CONFLICT(${conflict}) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}` : sql;
};
const run = (table: string, row: Row, conflict?: string) => st(insertSql(table, row, conflict)).run(row);

/* ---------------- API ---------------- */

export function load(): DbSnapshot {
  const chats = new Map<string, ChatMessage[]>();
  for (const r of st("SELECT * FROM messages ORDER BY demo_id, seq").all() as Row[]) {
    (chats.get(r.demo_id) ?? chats.set(r.demo_id, []).get(r.demo_id)!).push(messageOf(r));
  }
  const versions = new Map<string, Version[]>();
  for (const r of st("SELECT * FROM versions ORDER BY demo_id, number").all() as Row[]) {
    (versions.get(r.demo_id) ?? versions.set(r.demo_id, []).get(r.demo_id)!).push(versionOf(r));
  }
  const settings = new Map((st("SELECT key, value FROM settings").all() as Row[]).map((r) => [r.key, JSON.parse(r.value)]));
  return {
    projects: (st("SELECT * FROM projects ORDER BY created_at, id").all() as Row[]).map(projectOf),
    demos: (st("SELECT * FROM demos ORDER BY created_at, id").all() as Row[]).map((r) => demoOf(r, chats.get(r.id) ?? [], versions.get(r.id) ?? [])),
    settings: { cli: settings.get("cli") ?? null, defaults: settings.get("defaults") ?? null },
  };
}

/** Applies a batch from the renderer in one transaction. A demo upsert replaces its messages and versions. */
export function save(changes: DbChanges): void {
  tx(conn(), () => {
    for (const p of changes.projects?.upsert ?? []) run("projects", projectRow(p), "id");
    for (const d of changes.demos?.upsert ?? []) {
      run("demos", demoRow(d), "id");
      st("DELETE FROM messages WHERE demo_id = ?").run(d.id);
      d.chat.forEach((m, i) => run("messages", messageRow(d.id, m, i)));
      st("DELETE FROM versions WHERE demo_id = ?").run(d.id);
      for (const v of d.versions) run("versions", versionRow(d.id, v));
    }
    for (const id of changes.demos?.remove ?? []) st("DELETE FROM demos WHERE id = ?").run(id);
    for (const id of changes.projects?.remove ?? []) st("DELETE FROM projects WHERE id = ?").run(id);
    for (const [key, value] of Object.entries(changes.settings ?? {})) {
      if (value !== undefined) run("settings", { key, value: JSON.stringify(value) }, "key");
    }
  });
}

/** Records a job (idempotent; a later call can fill `dir`). */
export function jobStarted(info: JobInfo, dir?: string): void {
  st(
    `INSERT INTO jobs (id, kind, project_id, demo_id, status, started_at, dir) VALUES (?, ?, ?, ?, 'running', ?, ?)
     ON CONFLICT(id) DO UPDATE SET dir = COALESCE(excluded.dir, dir)`,
  ).run(info.jobId, info.kind, info.projectId, opt(info.demoId), info.startedAt, opt(dir));
}

export function jobFinished(jobId: string, status: Exclude<JobStatus, "running">, error?: string): void {
  st("UPDATE jobs SET status = ?, finished_at = ?, error = ? WHERE id = ? AND status = 'running'").run(status, Date.now(), opt(error), jobId);
}

export function getVersion(demoId: string, number: number): { demoId: string; demoName: string; format: Demo["brief"]["format"]; version: Version } | null {
  const r = st("SELECT v.*, d.name AS demo_name, d.brief AS demo_brief FROM versions v JOIN demos d ON d.id = v.demo_id WHERE v.demo_id = ? AND v.number = ?").get(demoId, number) as Row | undefined;
  if (!r) return null;
  const version = versionOf(r);
  return { demoId, demoName: r.demo_name, format: version.format ?? parse(r.demo_brief)?.format ?? "16:9", version };
}

/** Resolves a share id (`${demoId}${version.toString(36)}`, see share/) to its version. */
export function findShare(shortId: string): ReturnType<typeof getVersion> {
  for (const { id } of st("SELECT id FROM demos WHERE substr(?, 1, length(id)) = id").all(shortId) as Row[]) {
    const rest = shortId.slice(id.length);
    const n = parseInt(rest, 36);
    if (rest && n.toString(36) === rest) {
      const v = getVersion(id, n);
      if (v) return v;
    }
  }
  return null;
}

/** The transcribed view's HTML as the project's analysis has it now (refreshed and duplicated projects point elsewhere). */
export function viewHtml(projectId: string, viewId: string): string | null {
  const r = st("SELECT analysis FROM projects WHERE id = ?").get(projectId) as Row | undefined;
  const view = (parse(r?.analysis) as Analysis | null)?.views?.find((v) => v.id === viewId);
  return typeof view?.html === "string" ? view.html : null;
}

/** Absolute folders of known projects (rx-file:// may serve files inside them). */
export function projectFolders(): string[] {
  return (st("SELECT json_extract(code, '$.path') AS p FROM projects").all() as Row[]).map((r) => r.p).filter((p): p is string => typeof p === "string" && p !== "");
}
