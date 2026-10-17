// Self-check for the db sync diff: node --experimental-strip-types src/renderer/src/lib/db-sync.check.mjs
import assert from "node:assert/strict";
import { changesBetween, startDbSync } from "./db-sync.ts";

const p1 = { id: "p1" }, p2 = { id: "p2" }, d1 = { id: "d1" };
const cli = { version: "1", path: "/c" };
const base = { projects: [p1, p2], demos: [d1], cli, codex: null, agent: null, model: null, effort: null };

assert.equal(changesBetween(base, { ...base }), null, "same references: nothing to save");
assert.equal(changesBetween(base, { ...base, codexModels: [{ id: "runtime-only" }], modelStatus: "ready" }), null, "catalog state is never persisted");

const p1b = { ...p1, name: "x" }, d2 = { id: "d2" };
assert.deepEqual(changesBetween(base, { ...base, projects: [p1b], demos: [d2, d1] }), {
  projects: { upsert: [p1b], remove: ["p2"] },
  demos: { upsert: [d2], remove: [] },
});

assert.deepEqual(changesBetween(base, { ...base, model: "claude-haiku-5-5" }), { settings: { cli, codex: null, agent: null, model: "claude-haiku-5-5", effort: null } });
assert.deepEqual(changesBetween(base, { ...base, effort: "max" }), { settings: { cli, codex: null, agent: null, model: null, effort: "max" } });
assert.deepEqual(changesBetween(base, { ...base, codex: cli }), { settings: { cli, codex: cli, agent: null, model: null, effort: null } });

// Hydration: a demo saved before `style` existed loads as a walkthrough; a saved style stays.
globalThis.window = { addEventListener() {} };
let state = {};
const store = { setState: (x) => (state = { ...state, ...x }), getState: () => state, subscribe() {} };
const saved = (id, style) => ({ id, model: "claude-opus-5-5", effort: "low", options: { fps: 60 }, chat: [], versions: [], ...(style ? { style } : {}) });
const api = { db: { load: async () => ({ projects: [], demos: [saved("old"), saved("new", "polished")], settings: { cli, model: "claude-opus-5-5", effort: null } }), onFlush() {} } };
await startDbSync(api, store);
assert.deepEqual(state.demos.map((d) => d.style), ["walkthrough", "polished"]);
assert.equal(state.cli, cli);
assert.equal(state.model, "claude-opus-5-5");
assert.equal(state.codex, null, "legacy settings retain Claude and default Codex to unavailable");
assert.equal(state.agent, "claude");
assert.ok(state.demos.every((d) => d.agent === "claude"));
const legacyCodex = { ...saved("old-codex"), model: "gpt-5.6-luna", effort: "xhigh" };
const explicitCodex = { ...saved("arbitrary"), model: "claude-custom", agent: "codex" };
api.db.load = async () => ({ projects: [], demos: [legacyCodex, explicitCodex], settings: { cli, codex: cli, model: "gpt-5.6-luna", effort: "xhigh" } });
await startDbSync(api, store);
assert.deepEqual(state.demos.map((d) => [d.agent, d.model, d.effort]), [["codex", "gpt-5.6-luna", "xhigh"], ["codex", "claude-custom", "low"]], "legacy IDs and explicit agents remain intact");
assert.equal(state.agent, "codex", "legacy remembered Codex selection is inferred");
api.db.load = async () => ({ projects: [], demos: [], settings: { cli, codex: cli, agent: "codex", model: "claude-custom", effort: "low" } });
await startDbSync(api, store);
assert.equal(state.agent, "codex", "explicit remembered agent wins over the model's spelling");
assert.equal(state.model, "claude-custom");
console.log("db-sync: ok");
