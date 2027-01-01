#!/usr/bin/env node
// A stand-in for the `claude` CLI so UI tests run in seconds (REPLIX_CLAUDE_BIN=e2e/fake-claude.mjs).
// Speaks `claude -p --output-format stream-json --verbose`. On `/<any create-…-video skill> <job.json>` it reports a
// few steps through job.tools.progress and turns job.out (the skeleton, or a copy of the previous version) into a
// small working demo: 3 screens, captions, 2 clicks, timed to job.length (12 s on Auto). It never renders video.
// A skill with assets/frames/ (walkthrough, polished) gets its frame first, as SKILL.md says: when job.options.frame
// (missing: the style's default) isn't the page's data-frame (missing: made before frames, so browser), the page's two
// marked regions (FRAME:CSS, FRAME:HTML) are replaced by assets/frames/<frame>.html's and data-frame is set. A page
// without the markers (made before frames) fails the run: the fake doesn't do SKILL.md's conversion of such a page.
// Its polished scenes are all card scenes, so a fake polished video never shows the window chrome: check data-frame in the page, not pixels.
// Run as e2e/fake-codex.mjs (REPLIX_CODEX_BIN) it is the fake `codex` instead: speaks `codex exec --json`, takes
// `[$<any create-…-video skill>](<its SKILL.md>) <job.json>` on stdin, the model from `-m` and the effort from
// `-c model_reasoning_effort="<level>"`; `debug models` prints a small catalog (out of priority order, one model hidden).
// As `claude` it answers the `initialize` request (--input-format stream-json) with its models: an older Opus first, "default" a repeat.
// When the repo has public/logo.png it copies it with tools.image and shows it on the first screen.
// After writing job.out it runs tools.timeline and tools.frames (Replix runs them outside the sandbox) and a frames
// call with extra arguments, which Replix must refuse; a check that goes the other way fails the run.
// On `/write-video-style <job.json>` (a style job; Claude only) it is the writer skill: the four progress labels
// (Reading the video twice, details "1 of 2" and "2 of 2"), job.templates' kinetic skill copied as
// <out>/skill/create-custom-demo-video (its SKILL.md named so), <out>/style.json, and <out>/proof/index.html, a copy
// of job.tryOn.html with its assets/. The make path takes a user style's `/create-custom-demo-video <job.json>` too.
// Env:
//   REPLIX_FAKE_LOG=<file>                append {agent, argv, model, effort, skill, skillPath, prompt, job, claudeMds, frame} per run (--version and model list calls are not logged);
//                                         frame: {from, to}, the page's frame and the job's (swapped when they differ), null for a skill without frames
//   REPLIX_FAKE_FAIL_ONCE=<file>          if the file exists, delete it and succeed without touching job.out (one failed run;
//                                         a style job: without writing its outputs)
//   REPLIX_FAKE_HANG_ONCE=<file>          if the file exists, delete it and, after the 2nd step, wait until killed (one run to stop)
//   REPLIX_FAKE_REPLY_ONCE=<file>         if the file exists, delete it, write job.reply and leave job.out unchanged (one answered run)
import { execSync } from "node:child_process";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const argv = process.argv.slice(2);
const codex = /fake-codex\.mjs$/.test(process.argv[1] ?? "");
if (argv.includes("--version")) {
  console.log(codex ? "codex-cli 0.162.1 [fake]" : "2.1.296 (Claude Code) [fake]");
  process.exit(0);
}
if (codex && argv[0] === "debug" && argv[1] === "models") {
  console.log(JSON.stringify({ models: [
    { slug: "gpt-6.1-sol", display_name: "GPT-6.1-Sol", description: "Latest workhorse model for coding and everyday work.", visibility: "list", priority: 1, base_instructions: "…" },
    { slug: "gpt-reserve", display_name: "GPT-Reserve", description: "Fast and affordable agentic coding model.", visibility: "hide", priority: 0 },
    { slug: "gpt-6-astra", display_name: "GPT-6-Astra", description: "Frontier intelligence for the most demanding work.", visibility: "list", priority: 2 },
  ] }));
  process.exit(0);
}
if (!codex && argv.includes("--input-format")) {
  const m = (value, resolvedModel, displayName, description) => ({ value, resolvedModel, displayName, description });
  console.log(JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: "models", response: { models: [
    m("default", "claude-sonnet-5-6", "Default (recommended)", "Sonnet 5.6 · Most efficient for simpler tasks"),
    m("claude-opus-5-5", "claude-opus-5-5", "Opus 5.5", "Opus 5.5 · Previous Opus"),
    m("sonnet", "claude-sonnet-5-6", "Sonnet", "Sonnet 5.6 · Most efficient for simpler tasks"),
    m("fable", "claude-fable-5-2", "Fable", "Fable 5.2 · For your toughest challenges"),
    m("opus", "claude-opus-5-6[1m]", "Opus", "Opus 5.6 · For complex work and everyday tasks"),
    m("haiku", "claude-haiku-5-5", "Haiku", "Haiku 5.5 · Fastest for quick answers"),
  ] } } }));
  process.exit(0);
}
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const model = (codex ? flag("-m") : flag("--model")) ?? null;
const effort = (codex ? argv.find((a) => a.startsWith("model_reasoning_effort="))?.match(/="?(\w+)"?$/)?.[1] : flag("--effort")) ?? null;
const session = "fake-" + Math.random().toString(36).slice(2, 10);
const started = Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = (p) => p + Math.random().toString(36).slice(2, 12);
const out = (o) => process.stdout.write(JSON.stringify(codex ? o : { session_id: session, ...o }) + "\n");
const say = (text) =>
  codex
    ? out({ type: "item.completed", item: { id: rid("item_"), type: "agent_message", text } })
    : out({ type: "assistant", parent_tool_use_id: null, message: { role: "assistant", model: "fake", content: [{ type: "text", text }] } });
const tool = (name, input) => {
  if (codex) return out({ type: "item.completed", item: { id: rid("item_"), type: "command_execution", command: input.command ?? `${name} ${input.file_path}`, aggregated_output: "", exit_code: 0, status: "completed" } });
  const id = rid("toolu_");
  out({ type: "assistant", parent_tool_use_id: null, message: { role: "assistant", model: "fake", content: [{ type: "tool_use", id, name, input }] } });
  out({ type: "user", parent_tool_use_id: null, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] } });
};
const result = (is_error, text) =>
  codex
    ? out(is_error ? { type: "turn.failed", error: { message: text } } : { type: "turn.completed", usage: { input_tokens: 0, output_tokens: 0 } })
    : out({ type: "result", subtype: "success", is_error, result: text, total_cost_usd: 0, duration_ms: Date.now() - started, num_turns: 1 });
const fail = (text) => {
  result(true, text);
  process.exit(1);
};

// The prompt is the first positional argument, or stdin (Codex: always stdin, `-`).
let prompt = codex ? "" : (argv.find((a, i) => i > 0 && !a.startsWith("-") && !argv[i - 1].startsWith("--")) ?? "");
if (!prompt && !process.stdin.isTTY) for await (const chunk of process.stdin) prompt += chunk;
prompt = prompt.trim();
// Claude: `/<skill> <job.json>` (a style job: `/write-video-style <job.json>`); Codex: `[$<skill>](<its SKILL.md>) <job.json>`.
const [, skill = null, skillPath = "", jobFile] = prompt.match(codex ? /^\[\$(create-[a-z-]+-video)\]\(([^)]+)\)\s+(.+)$/ : /^\/(create-[a-z-]+-video|write-video-style)()\s+(.+)$/) ?? [];
let job = null;
try {
  job = jobFile ? JSON.parse(readFileSync(jobFile, "utf8")) : null;
} catch { /* reported below */ }
// The installed skill: Claude Code's in <cwd>/.claude/skills (cwd: the project dir), Codex's next to the SKILL.md it was given.
const frameDir = job && skill ? join(skillPath ? dirname(skillPath) : join(process.cwd(), ".claude", "skills", skill), "assets", "frames") : "";
// The style's default is DEFAULT_FRAME's (src/shared/options.ts): browser for polished, none for walkthrough.
const frame = frameDir && existsSync(frameDir)
  ? { from: readFileSync(job.out, "utf8").match(/ data-frame="([a-z]+)"/)?.[1] ?? "browser", to: job.options?.frame ?? (job.style === "polished" ? "browser" : "none") }
  : null;
if (process.env.REPLIX_FAKE_LOG) appendFileSync(process.env.REPLIX_FAKE_LOG, JSON.stringify({ agent: codex ? "codex" : "claude", argv, model, effort, skill, skillPath: skillPath || null, prompt, job, claudeMds: process.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS !== "1", frame }) + "\n");

if (codex) {
  out({ type: "thread.started", thread_id: session });
  out({ type: "turn.started" });
} else out({ type: "system", subtype: "init", cwd: process.cwd(), model: model ?? "fake", tools: [], permissionMode: flag("--permission-mode") ?? "default", claude_code_version: "2.1.296-fake" });

if (codex && skillPath && !existsSync(skillPath)) fail(`No skill at ${skillPath}`);
if (!job) fail(jobFile ? `Can't read ${jobFile}` : codex ? "fake-codex only handles [$create-<style>-video](<SKILL.md>) <job.json>" : "fake-claude only handles /create-<style>-video or /write-video-style <job.json>");

const once = process.env.REPLIX_FAKE_FAIL_ONCE;
const nowrite = !!once && existsSync(once);
if (nowrite) unlinkSync(once);
const hangOnce = process.env.REPLIX_FAKE_HANG_ONCE;
const hang = !!hangOnce && existsSync(hangOnce);
if (hang) unlinkSync(hangOnce);
const progress = (label, detail) => {
  const command = `${job.tools.progress} ${JSON.stringify(label)}${detail ? ` ${JSON.stringify(detail)}` : ""}`;
  tool("Bash", { command });
  try {
    execSync(command, { stdio: "pipe" });
  } catch (e) {
    fail(`progress failed: ${e.stderr}`);
  }
};

// The writer skill: a built-in skill stands in for the generated one, the try-on page for the proof.
if (skill === "write-video-style") {
  tool("Read", { file_path: jobFile });
  say(job.prompt ? `I'll change pass ${job.pass - 1}: ${job.prompt}` : "I'll read the video and build its style.");
  const steps = [["Cutting the video into frames"], ["Reading the video", "1 of 2"], ["Reading the video", "2 of 2"], ["Building the engine"], ["Trying it on your screens"]];
  for (const [k, [label, detail]] of steps.entries()) {
    progress(label, detail);
    await sleep(350);
    if (hang && k === 1) await new Promise(() => setInterval(() => {}, 60_000));
  }
  if (!nowrite) {
    const skillOut = join(job.out, "skill", "create-custom-demo-video");
    tool("Write", { file_path: join(skillOut, "SKILL.md"), content: "…" });
    cpSync(job.templates.find((t) => t.endsWith("create-kinetic-demo-video")), skillOut, { recursive: true });
    const md = join(skillOut, "SKILL.md");
    writeFileSync(md, readFileSync(md, "utf8").replace(/^name: .*$/m, "name: create-custom-demo-video"));
    writeFileSync(join(job.out, "style.json"), JSON.stringify({ description: "Bold headlines over your screens.", purpose: "Launch", bestFor: "Launch day", length: "20–30 s", ownCamera: true }));
    const proof = join(job.out, "proof");
    mkdirSync(proof, { recursive: true });
    copyFileSync(job.tryOn.html, join(proof, "index.html"));
    const assets = join(dirname(job.tryOn.html), "assets");
    if (existsSync(assets)) cpSync(assets, join(proof, "assets"), { recursive: true });
  }
  say("The style is ready.");
  result(false, "Done.");
  process.exit(0);
}

const replyOnce = process.env.REPLIX_FAKE_REPLY_ONCE;
if (replyOnce && existsSync(replyOnce)) {
  unlinkSync(replyOnce);
  tool("Write", { file_path: job.reply, content: "…" });
  writeFileSync(job.reply, "This demo is a Walkthrough, and its style can't change. …\n");
  result(false, "Done.");
  process.exit(0);
}

const v = Number(job.out.match(/v(\d+)[\\/](?:work[\\/])?index\.html$/)?.[1] ?? 1); // Codex's out is v<N>/work/index.html
tool("Read", { file_path: jobFile });
say(job.previous ? `I'll edit v${v - 1} into v${v}.` : "I'll build v1 from the skeleton.");
const steps = job.previous
  ? [`Reading v${v - 1}`, job.prompt ? "Making the changes" : job.length ? `Retiming to ${job.length}s` : "Retiming", "Checking stills"]
  : ["Finding the screens for this flow", "Copying the UI", "Writing the steps and captions", "Checking stills"];
for (const [k, label] of steps.entries()) {
  progress(label);
  await sleep(350);
  // A pending promise alone lets node exit: the interval keeps it alive until Stop kills it.
  if (hang && k === 1) await new Promise(() => setInterval(() => {}, 60_000));
}

// tools.image: a repo with public/logo.png (e2e's fake target) gets it in the first scene; a file outside the repo
// and a non-image must be refused.
let logo = "";
if (!nowrite && job.tools.image && existsSync(join(job.repo, "public", "logo.png")))
  for (const [file, ok] of [["public/logo.png", true], ["/etc/hosts", false], ["src/App.tsx", false]]) {
    const command = `${job.tools.image} ${file}`;
    tool("Bash", { command });
    let printed = null;
    try {
      printed = execSync(command, { stdio: "pipe" }).toString().trim();
    } catch { /* refused */ }
    if (!!printed !== ok) fail(`${command}: ${ok ? "failed" : "wasn't refused"}`);
    if (ok) logo = printed;
  }
tool("Write", { file_path: job.out, content: "…" });
if (!nowrite) writeFileSync(job.out, demo(framed(readFileSync(job.out, "utf8"))));
if (codex && !nowrite)
  for (const [command, ok] of [[job.tools.timeline, true], [`${job.tools.frames} 1,2`, true], [`${job.tools.frames} 1 --out /tmp/x`, false]]) {
    tool("Bash", { command });
    let passed = true;
    try {
      execSync(command, { stdio: "pipe" });
    } catch {
      passed = false;
    }
    if (passed !== ok) fail(`${command}: ${ok ? "failed" : "wasn't refused"}`);
  }
say(`v${v} is ready: about ${job.length ?? 12} seconds.`);
result(false, "Done.");
process.exit(0);

/** html in the job's frame: each marked region swapped for the frame file's block, data-frame set (SKILL.md, Frame). */
function framed(html) {
  if (!frame || frame.from === frame.to) return html;
  const file = readFileSync(join(frameDir, `${frame.to}.html`), "utf8");
  for (const region of [/\/\* FRAME:CSS BEGIN[\s\S]*?\/\* FRAME:CSS END \*\//, /<!-- FRAME:HTML BEGIN[\s\S]*?<!-- FRAME:HTML END -->/]) {
    const block = file.match(region)?.[0];
    if (!block || !region.test(html)) fail(`${job.out} has no FRAME markers to swap for the ${frame.to} frame`);
    html = html.replace(region, () => block);
  }
  return html.replace(/ data-frame="[a-z]+"/, ` data-frame="${frame.to}"`);
}

/** job.out with the fake's scenes and play(). Anchors: the scenes sit between `<div id="viewport">` and
 *  `<div id="ripple"></div>` (the launch skeleton: inside `<div class="rx-layer" id="rx-world">`, before the
 *  `rx-flat` layer); play() runs from `async function play() {` to the next line that is exactly `}`. */
function demo(html) {
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const launch = html.includes('id="rx-world"');
  const vp = launch ? '<div class="rx-layer" id="rx-world">' : '<div id="viewport">';
  const a = html.indexOf(vp);
  const b = html.indexOf(launch ? '  </div>\n  <div class="rx-layer" id="rx-flat">' : '<div id="ripple"></div>');
  const p = html.indexOf("async function play() {");
  const q = html.indexOf("\n}\n", p);
  if (a < 0 || b < a || p < b || q < 0) fail(`${job.out} has lost the skeleton's anchors`);

  // One 2-word caption per screen, held total/n. SKILL.md's hold rule (1.2 s + 0.45 s/word) needs 2.1 s each,
  // so a short target gets fewer screens: 5 s → 2 screens of 2.5 s.
  const TAP = 900 + 80 + 130 + 220; // tap(sel, 900): moveTo (ms + 80) + click (130 + 220)
  const total = (job.length ?? 12) * 1000;
  const shots = [
    { title: `Fake demo v${v}`, body: `${logo ? `<img id="fake-logo" src="${logo}" alt="" width="48" height="48">` : ""}<p>${esc((job.prompt || `Length: ${job.length ? `${job.length}s` : "Auto"}`).slice(0, 160))}</p>`, caption: `Version ${v}.` },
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
