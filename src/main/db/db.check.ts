// Runnable self-check for the database, and the option rules of the rows it stores: `npm run check:db`.
// Bundles with esbuild and runs under Electron's Node (ELECTRON_RUN_AS_NODE=1).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Demo, Project, UserStyle, UserTrack } from "@shared/types";
import { DEFAULT_OPTIONS, FRAMES, checkOptions, currentModel, frameFits, frameOf, modelAgent, modelLabel, recommendedModel, runKind } from "../../shared/options";
import { parseClaudeModels } from "../cli";
import { closeDb, dropUnusedMusic, dropUnusedStyles, getMusic, getStyle, listMusic, listStyles, load, migrate, openDb, putMusic, putStyle, save } from "./index";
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
  // `frame` is optional: options saved before frames validate and have none, a given one is kept, a bad one refused.
  assert.equal("frame" in checkOptions(DEFAULT_OPTIONS), false);
  assert.equal(checkOptions({ ...DEFAULT_OPTIONS, frame: "laptop" }).frame, "laptop");
  for (const frame of ["phone", null]) assert.throws(() => checkOptions({ ...DEFAULT_OPTIONS, frame }), { message: "Invalid option frame" });
  assert.deepStrictEqual(FRAMES.map((f) => f.id), ["none", "browser", "window", "laptop"]);
  assert.equal(frameOf(DEFAULT_OPTIONS, "walkthrough"), "none");
  assert.equal(frameOf(DEFAULT_OPTIONS, "polished"), "browser");
  assert.equal(frameOf({ frame: "window" }, "polished"), "window");
  assert.equal(frameOf(DEFAULT_OPTIONS, "s-a"), "none"); // a user style's skill draws no frame
  assert.ok(!frameFits("laptop", "9:16") && frameFits("laptop", "16:9") && frameFits("browser", "9:16"));
  // A Send makes a page (agent) with text, a yellow Length or Frame, or no version yet; else it renders the latest.
  assert.deepStrictEqual([runKind(false, "", []), runKind(true, "", ["voice"]), runKind(true, "", ["length"]), runKind(true, "", ["frame"]), runKind(true, "tweak", ["voice"])], ["make", "render", "make", "make", "make"]);

  // Fresh DB: every migration runs.
  const fresh = join(dir, "fresh.db");
  openDb(fresh);
  const settings = { cli: { version: "2.1.296", path: "/usr/bin/claude" }, codex: { version: "0.162.1", path: "/usr/bin/codex" }, model: "gpt-5.6-sol" as const, effort: "low" as const, defaultMusic: "u-abc-1" as const, favoriteStyles: ["launch" as const, "walkthrough" as const] };
  save({ projects: { upsert: [project] }, demos: { upsert: [demo] }, settings });
  assert.deepStrictEqual(load(), { projects: [project], demos: [demo], settings });

  // An upsert replaces the whole demo; a copy may reuse message ids; a frame round-trips.
  const edited: Demo = { ...demo, chat: demo.chat.slice(0, 2), versions: [], changed: [] };
  const copy: Demo = { ...demo, id: "d2", createdAt: 1200, options: { ...options, frame: "window" } };
  save({ demos: { upsert: [edited, copy] }, settings: { cli: null } });
  assert.deepStrictEqual(load().demos, [edited, copy]);
  assert.deepStrictEqual(load().settings, { cli: null, codex: settings.codex, model: "gpt-5.6-sol", effort: "low", defaultMusic: "u-abc-1", favoriteStyles: ["launch", "walkthrough"] });
  save({ settings: { defaultMusic: null, favoriteStyles: [] } });
  assert.equal(load().settings.defaultMusic, null);
  assert.deepStrictEqual(load().settings.favoriteStyles, []);

  // Music rows (main writes them): whole JSON, in the order added; an upsert keeps the place.
  const track = (id: `u-${string}`, removed = false): UserTrack => ({ id, name: `Track ${id}`, file: join(dir, "music", `${id}.mp3`), ext: "mp3", duration: 12.5, lufs: -14.2, addedAt: 1000, removed });
  const [a, b, c] = [track("u-a"), track("u-b", true), track("u-c", true)];
  for (const t of [a, b, c]) putMusic(t);
  putMusic({ ...a, name: "Renamed" });
  assert.deepStrictEqual(listMusic(), [{ ...a, name: "Renamed" }, b, c]);
  assert.deepStrictEqual(getMusic("u-b"), b);
  assert.equal(getMusic("u-x"), null);
  // GC: a removed track no demo picks goes (u-c); one a demo picks stays (u-b), and so does one not removed (u-a).
  save({ demos: { upsert: [{ ...copy, options: { ...copy.options, music: "u-b" } }] } });
  assert.deepStrictEqual(dropUnusedMusic(), [c]);
  assert.deepStrictEqual(listMusic().map((t) => t.id), ["u-a", "u-b"]);
  save({ demos: { upsert: [copy] } });
  assert.deepStrictEqual(dropUnusedMusic(), [b]);
  assert.deepStrictEqual(listMusic().map((t) => t.id), ["u-a"]);

  // Style rows (main writes them): the same, and GC by a demo's style.
  const style = (id: `s-${string}`, removed = false): UserStyle => ({
    id, label: `Style ${id}`, short: "Mine", description: "", purpose: "", bestFor: "", length: "", ownCamera: false,
    reference: { file: join(dir, "styles", id, "reference.mp4"), name: "ref.mp4", duration: 4, width: 320, height: 240, fps: 25 },
    poster: join(dir, "styles", id, "poster.jpg"), tryOn: { html: "/v1/index.html", options, title: "Launch tour v1" }, pass: 0, proof: null,
    run: { runId: "r1", pass: 1, prompt: "", state: "making", steps: [{ label: "Reading the video", done: false, detail: "1 of 2" }], startedAt: 5 }, createdAt: 1000, removed,
  });
  const [sa, sb, sc] = [style("s-a"), style("s-b", true), style("s-c", true)];
  for (const s of [sa, sb, sc]) putStyle(s);
  putStyle({ ...sa, label: "Renamed", run: null, pass: 1 });
  assert.deepStrictEqual(listStyles(), [{ ...sa, label: "Renamed", run: null, pass: 1 }, sb, sc]);
  assert.deepStrictEqual(getStyle("s-b"), sb);
  assert.equal(getStyle("s-x"), null);
  save({ demos: { upsert: [{ ...copy, style: "s-b" }] } });
  assert.deepStrictEqual(dropUnusedStyles(), [sc]);
  assert.deepStrictEqual(load().demos.find((d) => d.id === "d2")?.style, "s-b");
  save({ demos: { upsert: [copy] } });
  assert.deepStrictEqual(dropUnusedStyles(), [sb]);
  assert.deepStrictEqual(listStyles().map((s) => s.id), ["s-a"]);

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
  assert.deepStrictEqual(load(), { projects: [], demos: [], settings: { cli: null, codex: settings.codex, model: "gpt-5.6-sol", effort: "low", defaultMusic: null, favoriteStyles: [] } });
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
  assert.deepStrictEqual(load(), { projects: [], demos: [], settings: { cli: null, codex: null, model: null, effort: null, defaultMusic: null, favoriteStyles: [] } });
  assert.deepStrictEqual(listMusic(), []);
  assert.deepStrictEqual(listStyles(), []);
  closeDb();
  const upgraded = new DatabaseSync(old);
  assert.equal(userVersion(upgraded), migrations.length);
  assert.deepStrictEqual(tables(upgraded), ["demos", "music", "projects", "settings", "styles"]);

  // A failing migration rolls back and leaves user_version alone.
  assert.throws(() => migrate(upgraded, [...migrations, "CREATE TABLE ok (x); THIS IS NOT SQL"]));
  assert.equal(userVersion(upgraded), migrations.length);
  assert.deepStrictEqual(tables(upgraded), ["demos", "music", "projects", "settings", "styles"]);
  upgraded.close();

  // Migration 4, on demos saved before frames: a walkthrough or polished one with a version gets "browser" (its pages
  // have a browser bar), so does one saved before styles (a walkthrough); one without a version, and other styles,
  // get none, and a frame already set stays. Only the demo's options change: its messages' and versions' stay.
  const framed = join(dir, "framed.db");
  const v3 = new DatabaseSync(framed);
  migrate(v3, migrations.slice(0, 3));
  v3.prepare("INSERT INTO projects (id, data) VALUES (?, ?)").run(project.id, JSON.stringify(project));
  const rows: Record<string, Partial<Demo>> = {
    w: { style: "walkthrough" },
    p: { style: "polished" },
    old: { style: undefined },
    w0: { style: "walkthrough", versions: [] },
    a: { style: "aurora" },
    set: { style: "walkthrough", options: { ...options, frame: "window" } },
  };
  for (const [id, x] of Object.entries(rows)) v3.prepare("INSERT INTO demos (id, project_id, data) VALUES (?, ?, ?)").run(id, project.id, JSON.stringify({ ...demo, id, ...x }));
  v3.close();
  openDb(framed);
  const after = load().demos;
  assert.deepStrictEqual(after.map((d) => [d.id, d.options.frame]), [["w", "browser"], ["p", "browser"], ["old", "browser"], ["w0", undefined], ["a", undefined], ["set", "window"]]);
  assert.deepStrictEqual(after[0], { ...demo, id: "w", style: "walkthrough", options: { ...options, frame: "browser" } });
  closeDb();

  // Claude Code's model list: "default" and [1m] repeats dropped, the newest Opus recommended wherever it stands.
  const answer = (models: unknown) => JSON.stringify({ type: "control_response", response: { response: { models } } });
  const models = parseClaudeModels(`noise\n${answer([
    { value: "default", resolvedModel: "claude-opus-5-9", description: "Opus 5.9 · Default" },
    { value: "old", resolvedModel: "claude-opus-4-20250514", description: "Opus 4 · Old" },
    { value: "opus", resolvedModel: "claude-opus-5-10[1m]", description: "Opus 5.10 · Best" },
    { value: "sonnet", resolvedModel: "claude-sonnet-6", description: "Fast" },
    { value: "x", resolvedModel: "us.anthropic.claude-opus-9-v1:0" },
  ])}\n`);
  assert.deepStrictEqual(models?.map((m) => [m.id, m.label, m.description]), [
    ["claude-opus-4-20250514", "Opus 4", "Old"], ["claude-opus-5-10", "Opus 5.10", "Best"], ["claude-sonnet-6", "Sonnet 6", "Fast"], ["claude-opus-5-9", "Opus 5.9", "Default"],
  ]);
  assert.deepStrictEqual([parseClaudeModels(""), parseClaudeModels(answer([])), parseClaudeModels(answer(undefined))], [undefined, undefined, undefined]);
  const found = { version: "1", path: "claude", models };
  assert.equal(recommendedModel("claude", found), "claude-opus-5-10");
  assert.equal(recommendedModel("claude", null), "claude-opus-5-6");
  assert.deepStrictEqual(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "gpt-6.1-sol"].map((m) => currentModel(m, found)), ["claude-opus-5-10", "claude-sonnet-6", "claude-opus-5-10", "gpt-6.1-sol"]);
  assert.deepStrictEqual([modelAgent("claude-opus-5-5"), modelAgent("gpt-6-astra"), modelLabel("claude-opus-5-5"), modelLabel("gpt-x")], ["claude", "codex", "Opus 5.5", "gpt-x"]);

  console.log("db.check: ok");
} finally {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
}
