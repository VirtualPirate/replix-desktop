// Self-check for the db sync diff: node --experimental-strip-types src/renderer/src/lib/db-sync.check.mjs
import assert from "node:assert/strict";
import { changesBetween } from "./db-sync.ts";

const p1 = { id: "p1" }, p2 = { id: "p2" }, d1 = { id: "d1" };
const cli = { version: "1", path: "/c" };
const base = { projects: [p1, p2], demos: [d1], cli, model: null, effort: null };

assert.equal(changesBetween(base, { ...base }), null, "same references: nothing to save");

const p1b = { ...p1, name: "x" }, d2 = { id: "d2" };
assert.deepEqual(changesBetween(base, { ...base, projects: [p1b], demos: [d2, d1] }), {
  projects: { upsert: [p1b], remove: ["p2"] },
  demos: { upsert: [d2], remove: [] },
});

assert.deepEqual(changesBetween(base, { ...base, model: "claude-haiku-5-5" }), { settings: { cli, model: "claude-haiku-5-5", effort: null } });
assert.deepEqual(changesBetween(base, { ...base, effort: "max" }), { settings: { cli, model: null, effort: "max" } });
console.log("db-sync: ok");
