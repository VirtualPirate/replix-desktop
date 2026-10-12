#!/usr/bin/env node
// A stand-in for the `claude` CLI so UI tests run in seconds (REPLIX_CLAUDE_BIN=e2e/fake-claude.mjs).
// Speaks `claude -p --output-format stream-json --verbose`. On `/create-product-demo-video <job.json>` it reports a
// few steps through job.tools.progress and turns job.out (the skeleton, or a copy of the previous version) into a
// small working demo: 3 screens, captions, 2 clicks, timed to job.length (12 s on Auto). It never renders video.
// Env:
//   REPLIX_FAKE_DELAY_MS=350              pause between progress steps
//   REPLIX_FAKE_LOG=<file>                append {argv, model, prompt, job} per run (--version calls are not logged)
//   REPLIX_FAKE_FAIL=auth|crash|nowrite   nowrite: succeed without touching job.out
//   REPLIX_FAKE_FAIL_ONCE=<file>          if the file exists, delete it and act as nowrite (one failed run)
import { execSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

const argv = process.argv.slice(2);
if (argv.includes("--version")) {
  console.log("2.1.296 (Claude Code) [fake]");
  process.exit(0);
}
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const DELAY = Number(process.env.REPLIX_FAKE_DELAY_MS ?? 350);
const session = "fake-" + Math.random().toString(36).slice(2, 10);
const started = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (o) => process.stdout.write(JSON.stringify({ session_id: session, ...o }) + "\n");
const say = (text) => out({ type: "assistant", parent_tool_use_id: null, message: { role: "assistant", model: "fake", content: [{ type: "text", text }] } });
const tool = (name, input) => {
  const id = "toolu_" + Math.random().toString(36).slice(2, 12);
  out({ type: "assistant", parent_tool_use_id: null, message: { role: "assistant", model: "fake", content: [{ type: "tool_use", id, name, input }] } });
  out({ type: "user", parent_tool_use_id: null, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] } });
};
const result = (is_error, text) => out({ type: "result", subtype: "success", is_error, result: text, total_cost_usd: 0, duration_ms: Date.now() - started, num_turns: 1 });
const fail = (text) => {
  result(true, text);
  process.exit(1);
};

// The prompt is the first positional argument, or stdin.
let prompt = argv.find((a, i) => i > 0 && !a.startsWith("-") && !argv[i - 1].startsWith("--")) ?? "";
if (!prompt && !process.stdin.isTTY) for await (const chunk of process.stdin) prompt += chunk;
prompt = prompt.trim();
const jobFile = prompt.match(/^\/create-product-demo-video\s+(.+)$/)?.[1];
let job = null;
try {
  job = jobFile ? JSON.parse(readFileSync(jobFile, "utf8")) : null;
} catch { /* reported below */ }
if (process.env.REPLIX_FAKE_LOG) appendFileSync(process.env.REPLIX_FAKE_LOG, JSON.stringify({ argv, model: flag("--model") ?? null, prompt, job }) + "\n");

out({ type: "system", subtype: "init", cwd: process.cwd(), model: flag("--model") ?? "fake", tools: [], permissionMode: flag("--permission-mode") ?? "default", claude_code_version: "2.1.296-fake" });

if (process.env.REPLIX_FAKE_FAIL === "auth") {
  out({ type: "assistant", parent_tool_use_id: null, error: "authentication_failed", message: { role: "assistant", model: "<synthetic>", content: [{ type: "text", text: "Not logged in · Please run /login" }] } });
  fail("Not logged in · Please run /login");
}
if (process.env.REPLIX_FAKE_FAIL === "crash") {
  process.stderr.write("fake crash\n");
  process.exit(3);
}
if (!job) fail(jobFile ? `Can't read ${jobFile}` : "fake-claude only handles /create-product-demo-video <job.json>");

let nowrite = process.env.REPLIX_FAKE_FAIL === "nowrite";
const once = process.env.REPLIX_FAKE_FAIL_ONCE;
if (once && existsSync(once)) {
  unlinkSync(once);
  nowrite = true;
}

const v = Number(job.out.match(/v(\d+)[\\/]index\.html$/)?.[1] ?? 1);
tool("Read", { file_path: jobFile });
say(job.previous ? `I'll edit v${v - 1} into v${v}.` : "I'll build v1 from the skeleton.");
const steps = job.previous
  ? [`Reading v${v - 1}`, job.prompt ? "Making the changes" : job.length ? `Retiming to ${job.length}s` : "Retiming", "Checking stills"]
  : ["Finding the screens for this flow", "Copying the UI", "Writing the steps and captions", "Checking stills"];
for (const label of steps) {
  const command = `${job.tools.progress} ${JSON.stringify(label)}`;
  tool("Bash", { command });
  try {
    execSync(command, { stdio: "pipe" });
  } catch (e) {
    fail(`progress failed: ${e.stderr}`);
  }
  await sleep(DELAY);
}

tool("Write", { file_path: job.out, content: "…" });
if (!nowrite) writeFileSync(job.out, demo(readFileSync(job.out, "utf8")));
say(`v${v} is ready: about ${job.length ?? 12} seconds.`);
result(false, "Done.");
process.exit(0);

/** job.out with the fake's scenes and play(). Anchors: the scenes sit between `<div id="viewport">` and
 *  `<div id="ripple"></div>`; play() runs from `async function play() {` to the next line that is exactly `}`. */
function demo(html) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const vp = '<div id="viewport">';
  const a = html.indexOf(vp);
  const b = html.indexOf('<div id="ripple"></div>');
  const p = html.indexOf("async function play() {");
  const q = html.indexOf("\n}\n", p);
  if (a < 0 || b < a || p < b || q < 0) fail(`${job.out} has lost the skeleton's anchors`);

  // One 2-word caption per screen, held total/n. SKILL.md's hold rule (1.2 s + 0.45 s/word) needs 2.1 s each,
  // so a short target gets fewer screens: 5 s → 2 screens of 2.5 s.
  const TAP = 900 + 80 + 130 + 220; // tap(sel, 900): moveTo (ms + 80) + click (130 + 220)
  const total = (job.length ?? 12) * 1000;
  const shots = [
    { title: `Fake demo v${v}`, body: `<p>${esc((job.prompt || `Length: ${job.length ? `${job.length}s` : "Auto"}`).slice(0, 160))}</p>`, caption: `Version ${v}.` },
    { title: "Step one", body: '<button class="btn" id="fake-continue">Continue</button>', caption: "Click Continue.", tap: "#fake-continue" },
    { title: "Step two", body: '<button class="btn" id="fake-finish">Finish</button>', caption: "Click Finish.", tap: "#fake-finish" },
  ].slice(0, Math.min(3, Math.floor(total / 2100)));
  const hold = Math.round(total / shots.length);
  const scenes = shots.map((s, n) => `
    <section class="scene card-scene" data-scene="${n}">
      <div class="eyebrow">v${v}</div>
      <h1>${s.title}</h1>
      ${s.body}
    </section>`);
  const steps = shots.map((s, n) => `  scene(${n});
  say('${s.caption}');
${s.tap ? `  await tap('${s.tap}', 900);\n  await wait(${hold - TAP});` : `  await wait(${hold});`}`);
  const play = `async function play() {
  hideCursor(); place(640, 600, 0);
${steps.join("\n")}
}
`;
  return (html.slice(0, a + vp.length) + scenes.join("") + "\n\n    " + html.slice(b, p) + play + html.slice(q + 3))
    .replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\n?/g, ""); // tests stay offline
}
