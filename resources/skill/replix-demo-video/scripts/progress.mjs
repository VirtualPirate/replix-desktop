#!/usr/bin/env node
// Appends one progress line for Replix to show. Usage:
//   node progress.mjs <progress.jsonl> log "Found 214 files"     a finished step
//   node progress.mjs <progress.jsonl> active "Transcribing the dashboard"
//   node progress.mjs <progress.jsonl> view dashboard Dashboard  views/dashboard.html is final (optional display name)
//   node progress.mjs <progress.jsonl> counts 12 8 6             screens features workflows
//   node progress.mjs <progress.jsonl> step narration            film: open|prepare|narration|music|captions|final
//   node progress.mjs <progress.jsonl> scene 0 6                 film: filming scene index (0-based) of n
//   node progress.mjs <progress.jsonl> pct 0.42                  overall progress 0-1
import { appendFileSync } from "node:fs";

const [file, kind, ...rest] = process.argv.slice(2);
const num = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) fail(`not a number: ${v}`);
  return n;
};
function fail(msg) {
  console.error(`progress.mjs: ${msg}`);
  process.exit(1);
}
if (!file || !kind) fail("usage: progress.mjs <progress.jsonl> <log|active|view|counts|step|scene|pct> …");

const text = rest.join(" ").trim();
const line = {
  log: () => ({ t: "log", label: text }),
  active: () => ({ t: "active", label: text }),
  view: () => ({ t: "view", id: rest[0], ...(rest.length > 1 ? { name: rest.slice(1).join(" ") } : {}) }),
  counts: () => ({ t: "counts", screens: num(rest[0]), features: num(rest[1]), workflows: num(rest[2]) }),
  step: () => ({ t: "step", step: text }),
  scene: () => ({ t: "scene", index: num(rest[0]), of: num(rest[1]) }),
  pct: () => ({ t: "pct", pct: Math.max(0, Math.min(1, num(rest[0]))) }),
}[kind]?.();
if (!line) fail(`unknown kind: ${kind}`);
if (["log", "active", "view", "step"].includes(kind) && !text) fail(`${kind} needs a value`);
// One write call per line (O_APPEND), so parallel subagents never interleave.
appendFileSync(file, JSON.stringify(line) + "\n");
