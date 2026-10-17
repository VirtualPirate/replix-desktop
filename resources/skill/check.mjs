#!/usr/bin/env node
// `tools.timeline` and `tools.frames` for an agent whose sandbox can't start Replix's render engine (Codex). Asks
// Replix to run it (src/main/claude/checks.ts) and prints what it printed, with its exit code.
// Usage: node check.mjs <requests dir> <answers dir> timeline | frames <t1,t2,…>
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [requests, answers, tool, ...args] = process.argv.slice(2);
const id = randomUUID();
// Whole, or not there: Replix picks it up as soon as the name shows.
writeFileSync(join(requests, `.${id}`), JSON.stringify({ tool, args }));
renameSync(join(requests, `.${id}`), join(requests, `${id}.json`));

const answer = join(answers, `${id}.json`);
// Replix gives up on a check after 10 minutes.
const end = Date.now() + 11 * 60_000;
while (!existsSync(answer) && Date.now() < end) await sleep(200);
if (existsSync(answer)) {
  const { code, stdout, stderr } = JSON.parse(readFileSync(answer, "utf8"));
  // Not process.exit(): a pipe on macOS would lose what's still being written.
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code ?? 1;
} else {
  console.error("replix-check: Replix didn't answer. Run the command again.");
  process.exitCode = 1;
}
