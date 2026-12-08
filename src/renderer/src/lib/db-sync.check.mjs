// Self-check for the db sync diff: node --experimental-strip-types src/renderer/src/lib/db-sync.check.mjs
import assert from "node:assert/strict";
import { changesBetween, startDbSync } from "./db-sync.ts";

const p1 = { id: "p1" }, p2 = { id: "p2" }, d1 = { id: "d1" };
const cli = { version: "1", path: "/c" };
const favoriteStyles = [];
const base = { projects: [p1, p2], demos: [d1], cli, codex: null, model: null, effort: null, defaultMusic: null, favoriteStyles };

assert.equal(changesBetween(base, { ...base }), null, "same references: nothing to save");

const p1b = { ...p1, name: "x" }, d2 = { id: "d2" };
assert.deepEqual(changesBetween(base, { ...base, projects: [p1b], demos: [d2, d1] }), {
  projects: { upsert: [p1b], remove: ["p2"] },
  demos: { upsert: [d2], remove: [] },
});

assert.deepEqual(changesBetween(base, { ...base, model: "claude-haiku-5-5" }), { settings: { cli, codex: null, model: "claude-haiku-5-5", effort: null, defaultMusic: null, favoriteStyles } });
assert.deepEqual(changesBetween(base, { ...base, effort: "max" }), { settings: { cli, codex: null, model: null, effort: "max", defaultMusic: null, favoriteStyles } });
const codex = { version: "0.162.1", path: "/x" };
assert.deepEqual(changesBetween(base, { ...base, codex }), { settings: { cli, codex, model: null, effort: null, defaultMusic: null, favoriteStyles } }, "a found Codex is saved");
assert.deepEqual(changesBetween(base, { ...base, favoriteStyles: ["launch"] }), { settings: { cli, codex: null, model: null, effort: null, defaultMusic: null, favoriteStyles: ["launch"] } }, "a starred style is saved");

// Hydration: a demo saved before `style` existed loads as a walkthrough; a saved style stays.
globalThis.window = { addEventListener() {} };
let state = {};
const store = { setState: (x) => (state = { ...state, ...x }), getState: () => state, subscribe() {} };
const saved = (id, style) => ({ id, effort: "low", options: { fps: 60 }, chat: [], versions: [], ...(style ? { style } : {}) });
const api = { db: { load: async () => ({ projects: [], demos: [saved("old"), saved("new", "polished")], settings: { cli: null, codex: null, model: null, effort: null } }), onFlush() {} }, music: { list: async () => [] }, styles: { list: async () => [] } };
await startDbSync(api, store);
assert.deepEqual(state.demos.map((d) => d.style), ["walkthrough", "polished"]);
assert.deepEqual(state.favoriteStyles, [], "settings saved before favoriteStyles existed: none starred");
console.log("db-sync: ok");
