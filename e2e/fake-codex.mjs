#!/usr/bin/env node
import { createInterface } from "node:readline";
import { readFileSync, writeFileSync } from "node:fs";
import { FAKE_MODELS } from "./fake-codex-models.mjs";
if (process.argv[2] === "app-server") {
  if (process.env.REPLIX_FAKE_CATALOG_PID) writeFileSync(process.env.REPLIX_FAKE_CATALOG_PID, String(process.pid));
  let initialized = false;
  const out = (v) => process.stdout.write(JSON.stringify(v) + "\n");
  createInterface({ input: process.stdin }).on("line", (line) => {
    const m = JSON.parse(line);
    if (m.method === "initialize") return out({ id: m.id, result: { userAgent: "fake-codex" } });
    if (m.method === "initialized") { initialized = true; return; }
    let mode = process.env.REPLIX_FAKE_CATALOG_MODE;
    try { if (process.env.REPLIX_FAKE_CATALOG_MODE_FILE) mode = readFileSync(process.env.REPLIX_FAKE_CATALOG_MODE_FILE, "utf8").trim(); } catch {}
    if (mode === "hang") return;
    if (mode === "malformed") return process.stdout.write("invalid JSON\n");
    if (mode === "exit") return process.exit(2);
    if (mode === "error" || !initialized || m.method !== "model/list" || m.params.includeHidden !== false) return out({ id: m.id, error: { message: "Test catalog unavailable" } });
    const start = Number(m.params.cursor ?? 0);
    const data = mode === "empty" ? [] : FAKE_MODELS.slice(start, start + 2);
    out({ id: m.id, result: { data, nextCursor: mode === "cycle" ? "0" : mode === "empty" || start + 2 >= FAKE_MODELS.length ? null : String(start + 2) } });
  });
} else {
  process.env.REPLIX_FAKE_AGENT = "codex";
  await import("./fake-claude.mjs");
}
