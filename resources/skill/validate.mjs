#!/usr/bin/env node
// The host accepts only timeline/frames for the current version; no caller-selected paths or commands.
import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
const [requestFile, responseFile, operation, at] = process.argv.slice(2);
const id = randomUUID();
const request = { id, operation, ...(operation === "frames" ? { times: (at ?? "").split(",").map(Number) } : {}) };
const file = requestFile + "." + id;
const tmp = file + ".tmp";
writeFileSync(tmp, JSON.stringify(request), { flag: "wx" });
renameSync(tmp, file);
const deadline = Date.now() + 130_000;
while (Date.now() < deadline) {
  let response;
  try { response = JSON.parse(readFileSync(responseFile + "." + id, "utf8")); } catch {}
  if (response?.id === id) {
    if (response.error) { console.error(response.error); process.exit(1); }
    console.log(JSON.stringify(response.result, null, 2)); process.exit(0);
  }
  await setTimeout(100);
}
console.error("Replix validation timed out. Try again.");
process.exit(1);
