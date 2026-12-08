#!/usr/bin/env node
// Reports one step to Replix: node progress.mjs <progress.jsonl> "<label>" ["<detail>"]
// The app shows the newest label as the current step and every earlier one as done. A line with the same label as
// the last one only updates that step's detail (e.g. "5 of 10").
import { appendFileSync } from "node:fs";

const [file, label = "", detail = "", ...extra] = process.argv.slice(2);
if (!file || !label.trim() || extra.length) {
  console.error('usage: node progress.mjs <progress.jsonl> "<label>" ["<detail>"] (quote each)');
  process.exit(1);
}
const line = { t: "step", label: label.trim() };
if (detail.trim()) line.detail = detail.trim();
// One write per line (O_APPEND), so lines from parallel callers never interleave.
appendFileSync(file, JSON.stringify(line) + "\n");
