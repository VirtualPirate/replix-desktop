// Runnable self-check for the database: `npm run check:db`.
// Bundles with esbuild and runs under Electron's Node (ELECTRON_RUN_AS_NODE=1).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Demo, Project } from "@shared/types";
import { DEFAULT_OPTIONS } from "../../shared/options";
import { closeDb, load, migrate, openDb, save } from "./index";
import { migrations } from "./migrations";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
const dir = mkdtempSync(join(tmpdir(), "replix-db-"));
const tables = (d: InstanceType<typeof DatabaseSync>) => (d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
const userVersion = (d: InstanceType<typeof DatabaseSync>) => (d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;

const project: Project = { id: "p1", name: "Taskly", folder: "/home/me/taskly", archived: false, createdAt: 1000, updatedAt: 2000 };
const options = { ...DEFAULT_OPTIONS, voice: "leo" as const, length: 30, format: "9:16" as const };
const demo: Demo = {
  id: "d1",
  projectId: "p1",
  name: "Launch tour",
  agent: "claude",
  model: "claude-sonnet-5-5",
  effort: "xhigh",
  style: "polished",
  options,
  changed: ["length", "format"],
  tab: "captions",
  chat: [
    { id: "m2", role: "user", text: "Sign up and invite a teammate", options, changed: ["length"], style: "polished" },
    { id: "m3", role: "run", kind: "make", version: 1, steps: [{ label: "Reading the sign-up page", done: true }, { label: "Recording", done: false }], message: "m2" },
    { id: "m4", role: "version", version: 1 },
    { id: "m5", role: "user", text: "", options: DEFAULT_OPTIONS, changed: [] },
    { id: "m6", role: "error", version: 2, text: "Claude Code stopped before it wrote index.html.", message: "m5" },
  ],
  versions: [{ number: 1, createdAt: 1500, options, html: "/v1/index.html", video: "/v1/video.mp4", thumb: "/v1/thumb.jpg", frame: "/v1/frame.jpg", duration: 31.5, caption: null }],
  createdAt: 1100,
  updatedAt: 2100,
};

try {
  // Fresh DB: every migration runs.
  const fresh = join(dir, "fresh.db");
  openDb(fresh);
  const settings = { codex: null, agent: null, cli: { version: "2.1.296", path: "/usr/bin/claude" }, model: "claude-haiku-5-5" as const, effort: "low" as const };
  save({ projects: { upsert: [project] }, demos: { upsert: [demo] }, settings });
  assert.deepStrictEqual(load(), { projects: [project], demos: [demo], settings });

  // An upsert replaces the whole demo; a copy may reuse message ids.
  const edited: Demo = { ...demo, chat: demo.chat.slice(0, 2), versions: [], changed: [] };
  const copy: Demo = { ...demo, id: "d2", createdAt: 1200 };
  save({ demos: { upsert: [edited, copy] }, settings: { cli: null } });
  assert.deepStrictEqual(load().demos, [edited, copy]);
  assert.deepStrictEqual(load().settings, { cli: null, codex: null, agent: null, model: "claude-haiku-5-5", effort: "low" });

  // A failing batch changes nothing.
  assert.throws(() => save({ projects: { upsert: [{ ...project, name: "Renamed" }] }, demos: { upsert: [{ ...demo, id: "d3", projectId: "missing" }] } }));
  assert.equal(load().projects[0].name, "Taskly");

  // Removing a demo deletes its folder, unless a remaining demo (a duplicate) uses files in it.
  const demoDir = (id: string) => join(dir, "projects", "p1", "demos", id);
  for (const id of ["d3", "d4"]) mkdirSync(join(demoDir(id), "v1"), { recursive: true });
  const shared = { ...demo.versions[0], video: join(demoDir("d3"), "v1", "video.mp4") };
  save({ demos: { upsert: [{ ...demo, id: "d3", versions: [shared] }, { ...demo, id: "d4", versions: [shared] }] } });
  save({ demos: { remove: ["d3"] } });
  assert.ok(existsSync(demoDir("d3")), "d4 still plays d3's files");
  save({ demos: { remove: ["d4"] } });
  assert.ok(!existsSync(demoDir("d3")) && !existsSync(demoDir("d4")));

  // Removing a project cascades to its demos and deletes its folder, unless a duplicate project still plays its
  // files; then it goes with the duplicate.
  mkdirSync(join(demoDir("d5"), "v1"), { recursive: true });
  const kept = { ...demo.versions[0], video: join(demoDir("d5"), "v1", "video.mp4") };
  save({ projects: { upsert: [{ ...project, id: "p2" }] }, demos: { upsert: [{ ...demo, id: "d5", versions: [kept] }, { ...demo, id: "d6", projectId: "p2", versions: [kept] }] } });
  save({ projects: { remove: ["p1"] } });
  assert.ok(existsSync(demoDir("d5")), "the duplicate still plays p1's files");
  save({ projects: { remove: ["p2"] } });
  assert.deepStrictEqual(load(), { projects: [], demos: [], settings: { cli: null, codex: null, agent: null, model: "claude-haiku-5-5", effort: "low" } });
  assert.ok(!existsSync(join(dir, "projects", "p1")) && !existsSync(join(dir, "projects", "p2")));
  closeDb();

  // A DB at version 1 (the old schema, with rows): the new migration drops it all.
  const old = join(dir, "old.db");
  const raw = new DatabaseSync(old);
  raw.exec("PRAGMA foreign_keys = ON");
  migrate(raw, migrations.slice(0, 1));
  raw.exec(`
    INSERT INTO settings VALUES ('defaults', '{}');
    INSERT INTO projects (id, name, code, login, created_at, updated_at) VALUES ('p1', 'Old', '{}', '{}', 1, 1);
    INSERT INTO demos (id, project_id, name, named, phase, brief, scenes, settings, tab, created_at, updated_at) VALUES ('d1', 'p1', 'Old', 1, 'done', '{}', '[]', '{}', 'scene', 1, 1);
    INSERT INTO messages VALUES ('d1', 0, 'm1', 'user', 'hi', NULL, NULL, NULL);
    INSERT INTO versions (demo_id, number, scenes, settings, created_at) VALUES ('d1', 1, '[]', '{}', 1);
    INSERT INTO jobs (id, kind, project_id, status, started_at) VALUES ('j1', 'film', 'p1', 'running', 1);
  `);
  assert.equal(userVersion(raw), 1);
  raw.close();
  openDb(old);
  assert.deepStrictEqual(load(), { projects: [], demos: [], settings: { cli: null, codex: null, agent: null, model: null, effort: null } });
  closeDb();
  const upgraded = new DatabaseSync(old);
  assert.equal(userVersion(upgraded), migrations.length);
  assert.deepStrictEqual(tables(upgraded), ["demos", "projects", "settings"]);

  // A failing migration rolls back and leaves user_version alone.
  assert.throws(() => migrate(upgraded, [...migrations, "CREATE TABLE ok (x); THIS IS NOT SQL"]));
  assert.equal(userVersion(upgraded), migrations.length);
  assert.deepStrictEqual(tables(upgraded), ["demos", "projects", "settings"]);
  upgraded.close();

  console.log("db.check: ok");
} finally {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
}
