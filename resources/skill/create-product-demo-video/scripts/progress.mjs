#!/usr/bin/env node
// Reports one step to Replix: node progress.mjs <progress.jsonl> "<label>"
// The app shows the newest line as the current step and every earlier one as done.
import { appendFileSync } from "node:fs";

const [file, ...words] = process.argv.slice(2);
const label = words.join(" ").trim();
if (!file || !label) {
  console.error('usage: node progress.mjs <progress.jsonl> "<label>"');
  process.exit(1);
}
// One write per line (O_APPEND), so lines from parallel callers never interleave.
appendFileSync(file, JSON.stringify({ t: "step", label }) + "\n");
