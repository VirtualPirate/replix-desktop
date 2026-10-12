#!/usr/bin/env node
// A stand-in for the `claude` CLI so UI tests run in seconds (REPLIX_CLAUDE_BIN=e2e/fake-claude.mjs).
// Speaks the same stream-json protocol as `claude -p --output-format stream-json --verbose`.
//   Skill jobs (/replix-demo-video analyze|film|refresh <job.json>) write real outputs from fixtures
//   (REPLIX_FAKE_FIXTURES, default e2e/fixtures) with progress lines spread over a few seconds; film
//   calls the real render command from job.json so the UI gets a real mp4.
//   Prompt jobs (plan/chat/reimagine/describe) answer deterministically from the prompt.
// Env: REPLIX_FAKE_DELAY_MS (default 350) pace of progress lines; REPLIX_FAKE_PROMPT_MS (default 1200) prompt
// job latency; REPLIX_FAKE_FAIL=auth|crash|<mode> to fail.
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
if (argv.includes("--version") || argv.includes("-v")) {
  console.log("2.1.296 (Claude Code) [fake]");
  process.exit(0);
}
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const partial = argv.includes("--include-partial-messages");
const schema = flag("--json-schema");
const DELAY = Number(process.env.REPLIX_FAKE_DELAY_MS ?? 350);
const PROMPT_MS = Number(process.env.REPLIX_FAKE_PROMPT_MS ?? 1200);
const here = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(process.env.REPLIX_FAKE_FIXTURES ?? join(here, "fixtures"));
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
const finish = (result, extra = {}) => {
  out({ type: "result", subtype: "success", is_error: false, result, total_cost_usd: 0, duration_ms: Date.now() - started, num_turns: 1, ...extra });
  process.exit(0);
};
const fail = (result, extra = {}) => {
  out({ type: "result", subtype: "success", is_error: true, result, total_cost_usd: 0, duration_ms: Date.now() - started, ...extra });
  process.exit(1);
};

let prompt = argv.find((a, i) => i > 0 && !a.startsWith("-") && !argv[i - 1].startsWith("--")) ?? "";
if (!prompt && !process.stdin.isTTY) for await (const chunk of process.stdin) prompt += chunk;
prompt = prompt.trim();

out({ type: "system", subtype: "init", cwd: process.cwd(), model: flag("--model") ?? "fake", tools: [], permissionMode: flag("--permission-mode") ?? "default", claude_code_version: "2.1.296-fake" });

if (process.env.REPLIX_FAKE_FAIL === "auth") {
  out({ type: "assistant", parent_tool_use_id: null, error: "authentication_failed", message: { role: "assistant", model: "<synthetic>", content: [{ type: "text", text: "Not logged in · Please run /login" }] } });
  fail("Not logged in · Please run /login");
}
if (process.env.REPLIX_FAKE_FAIL === "crash") {
  process.stderr.write("fake crash\n");
  process.exit(3);
}

/* ---------------- skill jobs ---------------- */

const skill = prompt.match(/^\/replix-demo-video\s+(\w+)\s+(.+)$/);
if (skill) {
  const [, mode, jobFile] = skill;
  const job = JSON.parse(readFileSync(jobFile.trim(), "utf8"));
  const progress = (o) => appendFileSync(job.progress, JSON.stringify(o) + "\n");
  if (process.env.REPLIX_FAKE_FAIL === mode) fail(`Fake ${mode} failure`);
  if (mode === "analyze") await analyze(job, progress);
  else if (mode === "film") await film(job, progress);
  else if (mode === "refresh") await refresh(job, progress);
  else fail(`Unknown mode ${mode}`);
  finish("Done.");
}

/** HTML views to pretend we transcribed: <fixtures>/views, else any fixture dir's views/. */
function fixtureViews() {
  const dirs = [join(FIXTURES, "views"), ...(existsSync(FIXTURES) ? readdirSync(FIXTURES).map((d) => join(FIXTURES, d, "views")) : [])];
  const dir = dirs.find((d) => existsSync(d) && readdirSync(d).some((f) => f.endsWith(".html") && !f.includes(".next.")));
  if (!dir) fail(`No fixture views found under ${FIXTURES}`);
  return readdirSync(dir).filter((f) => f.endsWith(".html") && !f.includes(".next.")).sort().map((f) => ({ id: basename(f, ".html"), file: join(dir, f) }));
}
function targetsOf(html) {
  return [...html.matchAll(/data-target="([^"]+)"/g)].map((m) => m[1]);
}
function titleCase(id) {
  return id.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

async function analyze(job, progress) {
  const views = fixtureViews().slice(0, job.limits?.maxViews ?? 8);
  const vdir = join(job.outDir, "views");
  mkdirSync(vdir, { recursive: true });
  say("I'll read the project and transcribe its main screens.");
  progress({ t: "active", label: "Reading your code" });
  tool("Glob", { pattern: "**/*", path: job.projectDir });
  await sleep(DELAY);
  progress({ t: "log", label: `Found ${job.fileCount ?? 0} files` });
  await sleep(DELAY);
  progress({ t: "log", label: "Detected a Next.js app" });
  await sleep(DELAY);
  progress({ t: "log", label: `Found ${views.length + 4} screens` });
  progress({ t: "active", label: `Transcribing ${views.length} screens` });
  for (const v of views) {
    await sleep(DELAY);
    tool("Write", { file_path: join(vdir, `${v.id}.html`) });
    copyFileSync(v.file, join(vdir, `${v.id}.html`));
    progress({ t: "view", id: v.id, name: titleCase(v.id) });
  }
  const fixture = existsSync(join(FIXTURES, "analysis.json")) ? JSON.parse(readFileSync(join(FIXTURES, "analysis.json"), "utf8")) : null;
  const a = fixture ?? {
    productName: "Taskly",
    summary: "project management for small teams",
    framework: "Next.js app",
    hasLogin: true,
    views: views.map((v) => {
      const t = targetsOf(readFileSync(v.file, "utf8"));
      return { id: v.id, name: titleCase(v.id), path: v.id === "dashboard" ? "/" : `/${v.id}`, line: `The ${titleCase(v.id).toLowerCase()} keeps the work in view.`, defaultTarget: t[0] ?? "", sourceFiles: [`src/app/${v.id}/page.tsx`] };
    }),
    screens: views.map((v) => ({ id: v.id, name: titleCase(v.id), path: `/${v.id}`, view: v.id })),
    features: views.map((v, i) => ({ id: `f-${v.id}`, name: `${titleCase(v.id)} view`, description: `Everything about ${v.id.replace(/-/g, " ")} in one place.`, screenId: v.id, i })).map(({ i, ...f }) => f),
    workflows: [
      { id: "w-create-project", name: "Create a project", steps: 4 },
      { id: "w-add-task", name: "Add and assign a task", steps: 5 },
      { id: "w-review", name: "Review weekly progress", steps: 3 },
    ],
    interactions: ["Create a new project", "Open a task", "Assign a teammate", "Drag a card between columns", "Switch to timeline view"],
    suggestions: [
      { label: "Full product tour", seconds: 60, purpose: "Product tour", prompt: "A full product tour of Taskly for new visitors." },
      { label: "How to create a project", seconds: 30, purpose: "Onboarding", prompt: "A short how-to: create a project in Taskly and add the first task." },
      { label: "Launch teaser", seconds: 30, purpose: "Launch", prompt: "A punchy launch teaser for Taskly with fast cuts." },
      { label: "Timeline deep dive", seconds: 45, purpose: "Feature update", prompt: "Show how teams plan a sprint on Taskly's timeline." },
    ],
    ideas: [
      { label: "Invite a teammate", match: ["invite", "teammate"] },
      { label: "Drag a card to Done", match: ["drag"] },
      { label: "Weekly progress report", match: ["report"] },
      { label: "Assign a task", match: ["assign"] },
    ],
  };
  a.fileCount = job.fileCount ?? 0;
  await sleep(DELAY);
  progress({ t: "log", label: `Found ${a.features.length} features` });
  await sleep(DELAY);
  progress({ t: "log", label: `Mapped ${a.workflows.length} flows` });
  progress({ t: "counts", screens: a.screens.length, features: a.features.length, workflows: a.workflows.length });
  tool("Write", { file_path: join(job.outDir, "analysis.json") });
  writeFileSync(join(job.outDir, "analysis.json"), JSON.stringify(a, null, 2));
  progress({ t: "log", label: "Ready to plan your video" });
  say(`This is ${a.productName}. I transcribed ${views.length} screens.`);
}

async function film(job, progress) {
  progress({ t: "step", step: "open" });
  say("Preparing the film.");
  await sleep(DELAY);
  progress({ t: "step", step: "prepare" });
  const f = structuredClone(job.film);
  // One granular step so the steps path gets exercised: click the first scene's target.
  if (f.scenes[0]?.fx?.target) f.scenes[0].steps = [{ at: 0.2, do: "move", target: f.scenes[0].fx.target }, { at: 0.4, do: "click", target: f.scenes[0].fx.target }];
  mkdirSync(dirname(job.out.film), { recursive: true });
  writeFileSync(job.out.film, JSON.stringify(f, null, 2));
  await sleep(DELAY);
  if (!job.tools?.render) fail("job.json has no tools.render");
  const q = (p) => `"${p.replace(/(["\\$`])/g, "\\$1")}"`;
  const cmd = `${job.tools.render} film ${q(job.out.film)} --format ${job.format} --out ${q(job.out.video)} --thumb ${q(job.out.thumb)} --progress ${q(job.progress)}`;
  tool("Bash", { command: cmd });
  try {
    execSync(cmd, { stdio: ["ignore", "ignore", "pipe"] });
  } catch (e) {
    fail(`Render failed: ${String(e.stderr ?? e.message).slice(-400)}`);
  }
  writeFileSync(job.out.result, JSON.stringify({ protected: [{ text: "Replaced an email address with a sample one", scene: 1 }], notes: "Fake film: added a click to scene 1." }, null, 2));
  say("Your video is rendered.");
}

async function refresh(job, progress) {
  for (const v of job.views) {
    progress({ t: "active", label: `Updating ${v.name}` });
    await sleep(DELAY);
    const src = join(job.viewsDir, `${v.id}.html`);
    if (!existsSync(src)) continue;
    const badge = `<div style="position:absolute;top:12px;right:12px;padding:4px 10px;border-radius:999px;background:#16a34a;color:#fff;font:600 12px system-ui">Updated</div>`;
    writeFileSync(join(job.viewsDir, `${v.id}.next.html`), readFileSync(src, "utf8").replace(/<\/body>/i, `${badge}</body>`));
    progress({ t: "view", id: v.id });
  }
}

/* ---------------- prompt jobs ---------------- */

/** VIEWS section of productContext(): ids, names and targets. */
function viewsFromPrompt() {
  const views = [];
  const re = /^- ([a-z0-9-]+): "([^"]*)"[^\n]*\n\s+targets: ([^\n]*)\n\s+default target: ([^\n]*)/gm;
  for (const m of prompt.matchAll(re)) views.push({ id: m[1], name: m[2], targets: [...m[3].matchAll(/([a-z0-9-]+) \(/g)].map((x) => x[1]), def: m[4].trim() });
  return views.length ? views : [{ id: "dashboard", name: "Dashboard", targets: [], def: "" }];
}
const productName = () => prompt.match(/^PRODUCT: ([^,(\n]+)/m)?.[1]?.trim() ?? "the product";
const fx = (v, patch = {}) => ({ zoom: "gentle", target: v.def, cursor: false, click: "none", highlight: false, callout: false, calloutText: "", calloutPos: "auto", transition: "fade", speed: 1, ...patch });

async function structured(value) {
  await sleep(PROMPT_MS);
  tool("StructuredOutput", value);
  finish(JSON.stringify(value), { structured_output: value });
}

async function stream(text) {
  if (partial) {
    out({ type: "stream_event", parent_tool_use_id: null, event: { type: "message_start" } });
    for (let i = 0; i < text.length; i += 12) {
      out({ type: "stream_event", parent_tool_use_id: null, event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: text.slice(i, i + 12) } } });
      await sleep(25);
    }
  }
  say(text);
  finish(text);
}

if (schema && /Write the storyboard/.test(prompt)) {
  const views = viewsFromPrompt();
  const seconds = Number(prompt.match(/- Length: (\d+)s/)?.[1] ?? 60);
  const picks = views.slice(0, Math.max(2, Math.min(views.length, Math.round(seconds / 10))));
  const per = Math.max(3, Math.min(20, Math.round(seconds / picks.length)));
  const name = productName();
  const transitions = ["fade", "slide", "cut", "zoom"];
  const scenes = picks.map((v, i) => ({
    title: i === 0 ? `Open on ${v.name.toLowerCase()}` : i === picks.length - 1 ? `Close on ${v.name.toLowerCase()}` : `Explore ${v.name.toLowerCase()}`,
    duration: per,
    narration: i === 0 ? `This is ${name}, everything in one calm view.` : i === picks.length - 1 ? `${name}. Ready when you are.` : `The ${v.name.toLowerCase()} shows what matters at a glance.`,
    screen: v.id,
    fx: fx(v, { zoom: i % 2 ? "strong" : "gentle", cursor: i > 0 && i < picks.length - 1, click: i > 0 && i < picks.length - 1 ? "ripple" : "none", transition: transitions[i % 4], callout: i === picks.length - 1, calloutText: i === picks.length - 1 ? "Try it free" : "" }),
  }));
  await structured({ scenes });
} else if (schema && /fresh take/.test(prompt)) {
  const n = Number(prompt.match(/Give scene (\d+)/)?.[1] ?? 1);
  const screen = prompt.match(/Give scene \d+ \("[^"]*", screen ([a-z0-9-]+)/)?.[1];
  const v = viewsFromPrompt().find((x) => x.id === screen) ?? viewsFromPrompt()[0];
  await structured({ title: `A fresh look, take ${n}`, narration: `Here's another way to see the ${v.name.toLowerCase()}.`, fx: fx(v, { zoom: "strong", cursor: true, click: "ring" }) });
} else if (schema && /wants a new scene/.test(prompt)) {
  const text = prompt.match(/wants a new scene at position \d+: "([^"]*)"/)?.[1] ?? "New scene";
  const views = viewsFromPrompt();
  const v = views.find((x) => text.toLowerCase().includes(x.name.toLowerCase())) ?? views[0];
  const title = text.split(/\s+/).slice(0, 4).join(" ").replace(/^\w/, (c) => c.toUpperCase());
  await structured({ title, duration: 8, narration: `Next, ${text.toLowerCase().replace(/\.$/, "")}.`, screen: v.id, fx: fx(v, { cursor: true, click: "ripple", highlight: true }) });
} else if (schema) {
  await structured({});
} else {
  // chat
  const msg = (prompt.match(/User: ([^\n]*)\s*$/)?.[1] ?? "").toLowerCase();
  const count = Number(prompt.match(/STORYBOARD \((\d+) scenes/)?.[1] ?? 0);
  const durations = [...prompt.matchAll(/\[index \d+\] scene \d+ · "[^"]*" · (\d+)s/g)].map((m) => Number(m[1]));
  const titles = [...prompt.matchAll(/\[index \d+\] scene \d+ · "([^"]*)"/g)].map((m) => m[1]);
  const size = Number(prompt.match(/captions on \(\w+, (\d+)px/)?.[1] ?? 28);
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const editable = /\nEDITS YOU CAN MAKE/.test(prompt);
  let reply = "Got it. Tell me what to change in the storyboard.";
  let ops = [];
  if (!editable) reply = "Once the storyboard is ready, you can ask me to change any scene.";
  else if (/shorter/.test(msg) && count > 2) {
    ops = [{ op: "deleteScene", index: count - 2 }];
    reply = `Done. I removed "${titles[count - 2]}". The video is now ${mmss(durations.reduce((a, b) => a + b, 0) - durations[count - 2])}.`;
  } else if (/fade/.test(msg)) {
    ops = durations.map((_, index) => ({ op: "updateFx", index, patch: { transition: "fade" } }));
    reply = "Every scene now fades into the next.";
  } else if (/bigger captions/.test(msg)) {
    ops = [{ op: "updateSettings", patch: { captionSize: Math.min(48, size + 6) } }];
    reply = `Captions are now ${Math.min(48, size + 6)}px.`;
  } else if (/no cursor/.test(msg)) {
    ops = durations.map((_, index) => ({ op: "updateFx", index, patch: { cursor: false } }));
    reply = "Turned the cursor off in every scene.";
  } else if (/(make|create|render|film)\b.*\bvideo/.test(msg)) {
    ops = [{ op: "createVideo" }];
    reply = "Creating your video now.";
  }
  await sleep(PROMPT_MS / 3);
  await stream(`${reply}\n<ops>${JSON.stringify(ops)}</ops>`);
}
