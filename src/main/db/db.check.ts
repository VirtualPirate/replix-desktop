// Runnable self-check for the database: `npm run check:db`.
// Bundles with esbuild and runs under Electron's Node (ELECTRON_RUN_AS_NODE=1).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DbChanges } from "@shared/ipc";
import type { Demo, ProjectRecord, Scene, VideoSettings } from "@shared/types";
import { closeDb, findShare, getVersion, jobFinished, jobStarted, load, migrate, openDb, save } from "./index";
import { migrations } from "./migrations";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
const dir = mkdtempSync(join(tmpdir(), "replix-db-"));
const file = join(dir, "replix.db");
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const userVersion = (f: string) => {
  const d = new DatabaseSync(f);
  const v = (d.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  d.close();
  return v;
};

const settings = { voice: "ava", voiceFile: null, music: "soft-focus", musicVolume: 30, captions: true, captionX: 0 } as unknown as VideoSettings;
const scene: Scene = {
  id: "s1",
  title: "Open the board",
  duration: 6,
  narration: "Everything in one place.",
  screen: "board",
  fx: { zoom: "gentle", focusMode: "auto", target: "new-task", cursor: true, click: "ring", highlight: false, callout: true, calloutText: "One click", calloutPos: "auto", transition: "cut", speed: 1 },
  defaults: {} as Scene["defaults"],
  touched: ["title"],
};
scene.defaults = { title: scene.title, duration: 6, narration: scene.narration, screen: "board", fx: scene.fx };

const project: ProjectRecord = {
  id: "p1",
  name: "Taskly",
  appUrl: "http://localhost:3000",
  code: { source: "folder", value: "taskly", path: "/home/me/taskly", fileCount: 214 },
  createdAt: 1000,
  updatedAt: 2000,
  analysis: null,
  analysisLog: [{ label: "Found 214 files", state: "done" }],
  login: { mode: null, email: "" },
  archived: false,
};
const demo: Demo = {
  id: "d1abc",
  projectId: "p1",
  name: "Launch teaser",
  named: true,
  phase: "done",
  createdAt: 1100,
  updatedAt: 2100,
  brief: { prompt: "A 30s tour", seconds: 30, format: "16:9", purpose: null },
  scenes: [scene],
  chat: [
    { id: "m1", role: "user", text: "Make a tour" },
    { id: "m2", role: "ai", text: "Here's a storyboard.", card: "storyboard", key: "sb" },
    { id: "m3", role: "event", text: "Failed", card: "error", retry: "film" },
  ],
  settings,
  selectedSceneId: "s1",
  tab: "scene",
  createStartedAt: null,
  needsUpdate: false,
  versions: [
    { number: 1, scenes: [scene], settings, createdAt: 1500 },
    { number: 2, scenes: [scene], settings, format: "9:16", createdAt: 1600, downloadedAt: 1700, name: "15s teaser", access: "link", video: "/v2/out/video.mp4", thumb: "/v2/out/thumb.jpg", duration: 6.033, protected: [{ text: "me@x.com", scene: 0 }], sizes: { "1x1": "/v2/out/video-1x1.mp4" } },
  ],
  version: 2,
  ready: false,
  afterCreate: { name: "Teaser" },
  watch: { on: true, since: 1800, changed: false, pending: false, checkedAt: null },
};

try {
  // Fresh DB: every migration runs.
  openDb(file);
  const changes: DbChanges = {
    projects: { upsert: [project] },
    demos: { upsert: [demo] },
    settings: { cli: { version: "2.1.296", path: "/usr/bin/claude" }, defaults: { voice: "leo", format: "1:1", captions: false } },
  };
  save(changes);
  const expected = plain({ projects: [project], demos: [demo], settings: changes.settings });
  assert.deepStrictEqual(load(), expected);

  // Demo upsert replaces its messages and versions; a copied demo may reuse message ids.
  const edited: Demo = { ...demo, chat: demo.chat.slice(0, 1), versions: demo.versions.slice(1), version: null, ready: undefined, watch: undefined };
  const copy: Demo = { ...demo, id: "d2", createdAt: 1200 };
  save({ demos: { upsert: [edited, copy] } });
  assert.deepStrictEqual(load().demos, plain([edited, copy]));

  // A failing batch changes nothing.
  assert.throws(() => save({ projects: { upsert: [{ ...project, name: "Renamed" }] }, demos: { upsert: [{ ...demo, id: "d3", projectId: "missing" }] } }));
  assert.equal(load().projects[0].name, "Taskly");

  // Share lookup.
  assert.equal(getVersion("d2", 2)?.version.access, "link");
  assert.equal(getVersion("d2", 2)?.format, "9:16");
  assert.equal(getVersion("d2", 1)?.format, "16:9");
  assert.equal(findShare(`d2${(2).toString(36)}`)?.demoName, "Launch teaser");
  assert.equal(findShare("d1abc2")?.version.number, 2);
  assert.equal(findShare("d1abc1"), null); // v1 was removed from d1abc
  assert.equal(findShare("nope1"), null);

  // Jobs: a job left running when the app quit is cancelled on the next open.
  jobStarted({ jobId: "j1", kind: "film", projectId: "p1", demoId: "d1abc", startedAt: 3000 });
  jobStarted({ jobId: "j1", kind: "film", projectId: "p1", demoId: "d1abc", startedAt: 3000 }, "/jobs/j1");
  jobStarted({ jobId: "j2", kind: "plan", projectId: "p1", startedAt: 3001 });
  jobFinished("j2", "error", "boom");
  closeDb();

  // Upgrade an existing DB: only the new migration runs, data survives, a failing one rolls back.
  const raw = new DatabaseSync(file);
  const jobs = raw.prepare("SELECT id, status, error, dir FROM jobs ORDER BY id").all();
  assert.deepStrictEqual(plain(jobs), [
    { id: "j1", status: "running", error: null, dir: "/jobs/j1" },
    { id: "j2", status: "error", error: "boom", dir: null },
  ]);
  const next = [...migrations, "ALTER TABLE projects ADD COLUMN color TEXT"];
  migrate(raw, next);
  assert.throws(() => migrate(raw, [...next, "CREATE TABLE ok (x); THIS IS NOT SQL"]));
  assert.equal((raw.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, next.length);
  assert.equal(raw.prepare("SELECT name FROM sqlite_master WHERE name = 'ok'").get(), undefined);
  raw.close();

  openDb(file);
  assert.equal(userVersion(file), next.length);
  const after = load();
  assert.deepStrictEqual(after.demos, plain([edited, copy]));
  assert.deepStrictEqual(after.settings, expected.settings);
  closeDb();
  const reopened = new DatabaseSync(file);
  assert.equal((reopened.prepare("SELECT status FROM jobs WHERE id = 'j1'").get() as { status: string }).status, "cancelled");
  reopened.close();

  // Removing a project cascades to its demos, messages and versions.
  openDb(file);
  save({ projects: { remove: ["p1"] } });
  const empty = load();
  assert.equal(empty.projects.length + empty.demos.length, 0);
  closeDb();
  const leftovers = new DatabaseSync(file);
  assert.equal((leftovers.prepare("SELECT (SELECT count(*) FROM messages) + (SELECT count(*) FROM versions) AS n").get() as { n: number }).n, 0);
  leftovers.close();

  console.log("db.check: ok");
} finally {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
}
