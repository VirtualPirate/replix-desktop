#!/usr/bin/env node
// The Replix Desktop flow, driven like a user through the built app (Playwright for Electron), with
// checks printed as PASS/FAIL. --fake uses e2e/fake-claude.mjs and e2e/fake-codex.mjs (seconds, no cost);
// --real runs the real `claude` and `codex` (minutes and money per version: ask first). One of the two is required.
//
//   npx electron-vite build
//   node e2e/full-flow.mjs --user-data <dir> --fake [--target <project folder>] [--out <dir>]
//        [--app dist/linux-unpacked/replix]   (a packaged build instead of out/ via the dev electron)
//        [--phases setup,project,rules,v1,v2,images,pills,music,length,model,fail,stop,style,frame,userstyle,narrow,download,account,menus,restart,codex]
//
// Phases build on each other (v2 needs v1…) and can be re-entered on the same --user-data. Screenshots and
// results.json go to --out (default <user-data>/../e2e-out); saves land in <out>/saves (REPLIX_SAVE_DIR).
// The email-verification backend is a node:http fake (REPLIX_API_URL): e2e never calls api.replix.pro.
// The fakes log every run to <out>/claude-runs.jsonl (REPLIX_FAKE_LOG, `agent` says which): the checks read it and job.json.
import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { _electron } = require("playwright-core");

const arg = (name, d) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const fake = process.argv.includes("--fake");
// Real agents cost money: it needs an explicit --real, so a stray call (e.g. --help) only prints this.
if (!fake && !process.argv.includes("--real")) {
  console.log("usage: node e2e/full-flow.mjs --fake | --real [--user-data <dir>] [--target <dir>] [--out <dir>] [--app <binary>] [--phases a,b,…]");
  process.exit(2);
}
const packaged = arg("app") && resolve(arg("app"));
const userData = resolve(arg("user-data", join(desktop, "e2e-run", "userdata")));
const out = resolve(arg("out", join(dirname(userData), "e2e-out")));
const target = resolve(arg("target", fake ? join(out, "fake-target") : "/home/artaza-sameen/replix-demo-target"));
if (fake && !existsSync(target)) {
  mkdirSync(join(target, "src"), { recursive: true });
  writeFileSync(join(target, "src", "App.tsx"), "export default function App() {\n  return <button>New task</button>;\n}\n");
}
// The logo the fake agents copy with tools.image (a target made before it existed gets it too): a 1×1 png.
if (fake && !existsSync(join(target, "public", "logo.png"))) {
  mkdirSync(join(target, "public"), { recursive: true });
  writeFileSync(join(target, "public", "logo.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
}
/** The images a version's page shows from its assets/ folder that are there: [src, exists]. */
const pageAssets = (html) => [...readFileSync(html, "utf8").matchAll(/src="(assets\/[\w.-]+)"/g)].map((m) => [m[1], existsSync(join(dirname(html), m[1]))]);
const shots = join(out, "shots");
const saves = join(out, "saves");
const runsLog = join(out, "claude-runs.jsonl");
const failOnce = join(out, "fail-once");
const hangOnce = join(out, "hang-once");
const replyOnce = join(out, "reply-once");
// --fake: Codex's home is this fixture, not the machine's: a config.toml with sign-in, provider and other keys, and a user skill.
const codexHome = join(out, "codex-home");
if (fake) {
  mkdirSync(join(codexHome, "skills", "mine"), { recursive: true });
  writeFileSync(join(codexHome, "skills", "mine", "SKILL.md"), "---\nname: mine\ndescription: a user skill\n---\n");
  writeFileSync(join(codexHome, "config.toml"), 'cli_auth_credentials_store = "keyring" # sign-in\nmodel = "o3"\n\n[model_providers.corp]\nbase_url = "https://llm.example.com/v1"\n\n[mcp_servers.x]\ncommand = "x"\n');
}
// The fake email-verification backend: POST sends the link (counted), which counts as clicked 2 s later (GET says verified).
let linkSentAt = 0;
let linkPosts = 0;
const verifyApi = createServer((req, res) => {
  const post = req.method === "POST";
  if (post) {
    linkSentAt = Date.now();
    linkPosts++;
  }
  const email = new URL(req.url, "http://x").searchParams.get("email");
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(post ? { data: null, message: "Check your email", success: true } : { data: { email, verified: !!linkSentAt && Date.now() - linkSentAt >= 2000 }, message: "", success: true }));
});
await new Promise((r) => verifyApi.listen(0, "127.0.0.1", r));
verifyApi.unref();
/** VERIFY_EMAIL_TO_DOWNLOAD as built (src/shared/options.ts): off, Download saves with no dialog. */
const verifyOn = /VERIFY_EMAIL_TO_DOWNLOAD = true;/.test(readFileSync(join(desktop, "src", "shared", "options.ts"), "utf8"));
const ALL = "setup,project,rules,v1,v2,images,pills,music,length,model,fail,stop,style,frame,userstyle,narrow,download,account,menus,restart,codex";
// --real: the codex phase needs a real Codex and pays for two more versions, so it runs only when asked for.
const phases = arg("phases", fake ? ALL : ALL.replace(",codex", "")).split(",");
const PROMPT1 = "Show how to add a task: click New task, type a title, then save it.";
const PROMPT2 = "Add a closing screen that shows the finished task list.";
for (const d of [userData, shots, saves]) mkdirSync(d, { recursive: true });
// The run log counts agent runs from setup on: a new run from setup starts it again (phases re-run keep it).
if (phases.includes("setup")) rmSync(runsLog, { force: true });

/* ---------------- reporting ---------------- */

const results = [];
const t0 = Date.now();
const stamp = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`;
const log = (...a) => console.log(stamp(), ...a);
function check(name, ok, detail = "") {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 300) });
  console.log(stamp(), ok ? "PASS" : "FAIL", name, detail ? `— ${String(detail).slice(0, 200)}` : "");
  return !!ok;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, { timeout = 60_000, every = 300, what = "condition" } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(every);
  }
}

/* ---------------- the app ---------------- */

let app, page;
const consoleErrors = [];
const mainErrors = [];
/** `extra`: env on top (e.g. a CLI that isn't there); `dir`: another profile. */
async function launch(extra = {}, dir = userData) {
  const env = { ...process.env, REPLIX_E2E: "1", REPLIX_USER_DATA: dir, REPLIX_PICK_FOLDER: target, REPLIX_SAVE_DIR: saves, REPLIX_FAKE_LOG: runsLog, REPLIX_FAKE_FAIL_ONCE: failOnce, REPLIX_FAKE_HANG_ONCE: hangOnce, REPLIX_FAKE_REPLY_ONCE: replyOnce, REPLIX_API_URL: `http://127.0.0.1:${verifyApi.address().port}` };
  delete env.REPLIX_MODEL;
  // Both fakes: a --fake run must never reach the real `codex` this machine may have.
  if (fake) Object.assign(env, { REPLIX_CLAUDE_BIN: join(desktop, "e2e", "fake-claude.mjs"), REPLIX_CODEX_BIN: join(desktop, "e2e", "fake-codex.mjs"), CODEX_HOME: codexHome });
  Object.assign(env, extra);
  const exe = packaged || require("electron"); // the npm package exports its binary's path (Electron.app on macOS)
  app = await _electron.launch({ executablePath: exe, args: packaged ? ["--no-sandbox"] : ["--no-sandbox", desktop], env, timeout: 60_000 });
  // Whole lines: ALSA writes its "ALSA lib …" prefix, message and newline as separate writes, so a chunk can be a bare fragment.
  let partial = "";
  app.process().stderr?.on("data", (d) => {
    const lines = (partial + d).split("\n");
    partial = lines.pop();
    // Chromium's own noise (GPU/wayland, ALSA on a machine without a sound card) is not ours, nor the model and effort the model phase sends to be rejected,
    // nor the file the music phase adds that isn't audio, nor the videos the userstyle phase picks to be refused; exceptions from main are.
    for (const s of lines) if (/Error|exception|Unhandled/i.test(s) && !/^(\[\d+:\d+\/|ALSA lib )/.test(s) && !/'jobs:start': Error: Invalid (model|effort|style)|'music:add': Error: Couldn't read this file|'styles:(pickVideo|probe|create)': Error: (Couldn't read that file|This video is)/.test(s)) mainErrors.push(s.trim().slice(0, 400));
  });
  page = await app.firstWindow();
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => consoleErrors.push(`pageerror ${e.message}`.slice(0, 300)));
  await page.waitForLoadState("domcontentloaded");
  await page.setViewportSize({ width: 1440, height: 900 });
  await sleep(1000);
}
/** This checkout's live processes whose command line has `pattern` (ps, not pgrep: macOS's pgrep prints no command lines). */
// Lines under `${desktop}/.claude/worktrees/` are other sessions' e2e runs in worktrees of this checkout, not this run's.
const procs = (pattern) => spawnSync("ps", ["-A", "-ww", "-o", "pid=,args="], { encoding: "utf8" }).stdout.split("\n").filter((l) => l.includes(pattern) && l.includes(desktop) && !l.includes(`${desktop}/.claude/worktrees/`));
async function close() {
  await app.close();
  await sleep(1500);
  const left = procs("--replix-render");
  check("no --replix-render processes left after closing", left.length === 0, left.join(" | "));
}
const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) });
// The renderer writes the DB debounced (300 ms): give it time to flush before reading.
const db = async () => (await sleep(450), page.evaluate(() => window.replix.db.load()));
const demo = async () => (await db()).demos.find((d) => d.id === state.demoId);
const runs = () => (existsSync(runsLog) ? readFileSync(runsLog, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const jobsRunning = () => page.evaluate(async () => (await window.replix.jobs.list()).length);

const chat = () => page.getByRole("complementary", { name: "Chat" });
const tools = () => page.getByRole("complementary", { name: "Tools" });
const preview = () => page.getByRole("region", { name: "Preview" });
const composer = () => page.getByRole("textbox", { name: "Message" });
const sendButton = () => page.getByRole("button", { name: "Send", exact: true });
const pill = (name) => page.getByRole("group", { name: "Settings sent with your message" }).getByRole("button", { name: new RegExp(`^${name}:`) });
const modelButton = () => page.getByRole("button", { name: /^Model: / });
const effortButton = () => page.getByRole("button", { name: / effort$/ });
const styleButton = () => page.getByRole("button", { name: /^Style: / });
/** The fake's argv carries `--effort <level>`. */
const effortArg = (r) => r?.argv?.[r.argv.indexOf("--effort") + 1] === r?.effort && r?.effort;
const tab = (name) => tools().getByRole("tab", { name, exact: true }).click();
/** The Audio tab's Music select. */
const musicSelect = () => tools().getByLabel("Music", { exact: true });
/** A pill is yellow when its border is the --rx-changed colour. */
const yellow = async (name) => (await sleep(400), (await pill(name).evaluate((el) => getComputedStyle(el).borderTopColor)) === "rgb(245, 197, 66)"); // after the border transition
const pillText = (name) => pill(name).innerText().then((t) => t.replace(/\s+/g, " ").trim());
const toolbarTag = () => page.locator("header").first().innerText();

/** The demo under test, remembered so later runs reuse it. */
const stateFile = join(out, "state.json");
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};
const saveState = () => writeFileSync(stateFile, JSON.stringify(state, null, 2));
async function openDemo() {
  if (!state.demoId) throw new Error("no demo yet: run the project phase first");
  const want = `#/p/${state.projectId}/d/${state.demoId}`;
  if (!page.url().endsWith(want)) {
    await page.evaluate((h) => (location.hash = h), want);
    await sleep(800);
  }
  return demo();
}
const latest = (d) => d.versions.at(-1);

/** Sends `text` (may be empty) and waits for the next version; returns the demo. */
async function sendAndWait(text, { minutes = 3 } = {}) {
  const before = (await demo()).versions.length;
  if (text) await composer().fill(text);
  await sendButton().click();
  return until(async () => {
    const d = await demo();
    return d.versions.length > before && !(await jobsRunning()) && d;
  }, { timeout: minutes * 60_000, every: 700, what: `v${before + 1}` });
}
const ffprobe = (f) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate:format=duration", "-of", "json", f], { encoding: "utf8" }));
const versionDir = (d, n) => join(userData, "projects", d.projectId, "demos", d.id, `v${n}`);

/* ---------------- phases ---------------- */

const run = {
  async setup() {
    if (page.url().includes("#/welcome")) {
      await shot("01-welcome");
      await page.getByRole("button", { name: "Get started" }).click();
    }
    if (!page.url().includes("#/setup")) return log("setup already done");
    const txt = await until(async () => {
      const t = await page.locator("main").innerText();
      return /Claude Code \d/.test(t) && t;
    }, { timeout: 30_000, what: "Claude Code detected" });
    await shot("02-setup");
    // --real needs only Claude Code (Codex is optional there, as in the app).
    check(fake ? "setup finds Claude Code and Codex" : "setup finds Claude Code", /Claude Code \d+\.\d+/.test(txt) && (!fake || /Codex \d+\.\d+/.test(txt)), txt.replace(/\n+/g, " | ").slice(0, 160));
    await page.getByRole("button", { name: "Continue" }).click();
    await until(async () => page.url().endsWith("#/"), { what: "projects home" });
  },

  async project() {
    await page.evaluate(() => (location.hash = "#/new"));
    await page.getByRole("button", { name: "Choose folder" }).click();
    await until(async () => (await page.locator("main").innerText()).includes(target.split("/").pop()), { what: "folder picked" });
    await shot("03-new-project");
    await page.getByRole("main").getByRole("button", { name: /Start|Create/ }).last().click();
    await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()), { what: "workspace" });
    const id = page.url().split("/").pop();
    const d = await until(async () => (await db()).demos.find((x) => x.id === id), { what: "demo saved" });
    Object.assign(state, { projectId: d.projectId, demoId: d.id });
    saveState();
    await sleep(500);
    await shot("04-draft");
    check("a new project opens its first demo", true, page.url());
    check("toolbar reads Draft", /Draft/.test(await toolbarTag()));
    const texts = [];
    for (const n of ["Voice", "Music", "Captions", "Length", "Format", "Frame rate", "Auto zoom", "Frame"]) texts.push(await pillText(n));
    check("8 pills with the defaults (a new demo is Polished: Frame Browser)", texts.join(" | ") === "Voice Ava | Music Advertising marketing | Captions Minimal | Length Auto | Format 16:9 | Frame rate 30 fps | Auto zoom On | Frame Browser", texts.join(" | "));
    check("the opening question is in the thread", /What video do you want\?/.test(await chat().innerText()));
    check("model menu shows Opus 5.5", (await modelButton().getAttribute("aria-label")) === "Model: Opus 5.5");
    check("effort menu shows High (High effort to screen readers), right after the model", (await effortButton().getAttribute("aria-label")) === "High effort" && (await effortButton().innerText()).trim() === "High"
      && (await modelButton().evaluate((el) => el.nextElementSibling?.nextElementSibling?.getAttribute("aria-label"))) === "High effort");
    check("Tools opens on Audio", (await tools().getByRole("tab", { name: "Audio" }).getAttribute("aria-selected")) === "true");
  },

  async rules() {
    await openDemo();
    check("before v1: Send is off without text", await sendButton().isDisabled());
    await tab("Audio");
    await musicSelect().selectOption({ label: "Pulse (upbeat)" });
    check("before v1: a picked option turns its pill yellow", await yellow("Music"), await pillText("Music"));
    check("before v1: a yellow pill alone doesn't turn Send on", await sendButton().isDisabled());
    // Audio previews: the voice's play button and the track's beside the Music select, one sound at a time, never an option change.
    const playVoice = () => tools().getByRole("button", { name: "Play voice sample", exact: true });
    const playTrack = () => tools().getByRole("button", { name: "Play track", exact: true });
    const stopSample = () => tools().getByRole("button", { name: "Stop", exact: true });
    const sampleTime = () => tools().getByText(/^\d:\d\d \/ \d:\d\d$/);
    const voicePill = [await pillText("Voice"), await yellow("Voice")].join();
    const musicPill = [await pillText("Music"), await yellow("Music")].join();
    await playVoice().click();
    check("voice sample: its button becomes Stop and the time shows", (await stopSample().count()) === 1 && (await playVoice().count()) === 0 && (await sampleTime().isVisible()));
    const ran = await until(async () => /^0:0[1-9]/.test(await sampleTime().innerText()), { timeout: 4000, what: "sample time" }).catch(() => false);
    check("the voice sample plays (its time runs)", ran, await sampleTime().innerText().catch(() => "no time line"));
    await playTrack().click();
    check("playing a track stops the voice", (await playVoice().count()) === 1 && (await playTrack().count()) === 0 && (await stopSample().count()) === 1);
    const ran2 = await until(async () => /^0:0[1-9] \/ 0:15$/.test(await sampleTime().innerText()), { timeout: 4000, what: "the track's time" }).catch(() => false);
    check("the track's time line runs", ran2, await sampleTime().innerText().catch(() => "no time line"));
    check("playing the track leaves the Music pill as it was", [await pillText("Music"), await yellow("Music")].join() === musicPill, musicPill);
    await playVoice().click();
    check("playing the voice stops the track", (await playTrack().count()) === 1 && (await stopSample().count()) === 1 && (await sampleTime().isVisible()));
    await playTrack().click();
    await stopSample().click();
    check("a second press stops the track", (await stopSample().count()) === 0 && (await playTrack().count()) === 1 && (await sampleTime().count()) === 0);
    check("no sample failed to play", !/Couldn't play/.test(await tools().innerText()));
    check("playing a sample leaves the Voice pill as it was", [await pillText("Voice"), await yellow("Voice")].join() === voicePill, voicePill);
    await musicSelect().selectOption({ label: "Advertising marketing (upbeat)" });
    check("a pill set back stays yellow", (await yellow("Music")) && (await pillText("Music")) === "Music Advertising marketing");
    await tools().getByLabel("Voice", { exact: true }).selectOption({ label: "Off" });
    check("Voice Off disables its play button", await playVoice().isDisabled());
    await tools().getByLabel("Voice", { exact: true }).selectOption({ label: "Ava (warm)" });
    await modelButton().click();
    await page.getByRole("menuitemradio", { name: /Sonnet 5\.5/ }).click();
    check("changing the model alone doesn't turn Send on", await sendButton().isDisabled());
    await modelButton().click();
    await page.getByRole("menuitemradio", { name: /Opus 5\.5/ }).click();
    await effortButton().click();
    await page.getByRole("menuitemradio", { name: /^Low/ }).click();
    check("changing the effort alone doesn't turn Send on", await sendButton().isDisabled());
    await effortButton().click();
    await page.getByRole("menuitemradio", { name: /^High/ }).click();
    await composer().fill("x");
    check("text turns Send on", await sendButton().isEnabled());
    await composer().fill("");
    check("clearing the text turns Send off again", await sendButton().isDisabled());
  },

  async v1() {
    await openDemo();
    // New demos start on Polished; the main demo is a walkthrough so the rest of the suite covers that skill (the style phase covers Polished).
    await chat().getByRole("radiogroup", { name: "Style" }).getByRole("radio", { name: "Walkthrough", exact: true }).click();
    check("picking Walkthrough before v1 resets the frame to its default: Frame None", (await pillText("Frame")) === "Frame None", await pillText("Frame"));
    await composer().fill(PROMPT1);
    await sendButton().click();
    await until(async () => /Making v1/.test(await chat().innerText()), { timeout: 10_000, what: "Making v1" });
    await sleep(300);
    await shot("05-making-v1");
    check("while making v1: Send is off", await sendButton().isDisabled());
    check("while making v1: the model menu is off", await modelButton().isDisabled());
    check("while making v1: the effort menu is off", await effortButton().isDisabled());
    check("while making v1: preview says Making v1…", /Making v1/.test(await preview().innerText()));
    check("while making v1: the preview says about 20 minutes and to keep this window open", (await preview().innerText()).includes("About 20 minutes. Keep this window open."));
    check("while making v1: the run card says it takes about 20 minutes", (await chat().innerText()).includes("Takes about 20 minutes. Keep this window open until it's done."));
    check("Send cleared the yellow pills", !(await yellow("Music")));
    // Tools stay editable during a run.
    await tools().getByLabel("Voice", { exact: true }).selectOption({ label: "Maya (energetic)" });
    check("a Tools edit during the run turns its pill yellow", await yellow("Voice"), await pillText("Voice"));
    const d = await until(async () => {
      const x = await demo();
      return x.versions.length === 1 && !(await jobsRunning()) && x;
    }, { timeout: 3 * 60_000, every: 700, what: "v1" });
    await sleep(800);
    await shot("06-v1");
    const v = latest(d);
    const sent = d.chat.find((m) => m.role === "user");
    check("the sent message carries all options and the changed ones", sent && sent.options.music === "advertising-marketing" && sent.changed.includes("music"), JSON.stringify(sent?.changed));
    check("v1 saved with mp4, thumb, frame", existsSync(v.video) && existsSync(v.thumb) && existsSync(v.frame), v.video);
    check("v1 shows the repo's logo from its assets/ (tools.image; a file outside the repo and a non-image refused)",
      pageAssets(v.html).length === 1 && pageAssets(v.html)[0][1] && /^assets\/logo-[0-9a-f]{8}\.png$/.test(pageAssets(v.html)[0][0]), JSON.stringify(pageAssets(v.html)));
    const p = ffprobe(v.video);
    const vs = p.streams.find((s) => s.codec_type === "video");
    check("v1 is 1920×1080 with an audio track", vs.width === 1920 && vs.height === 1080 && p.streams.some((s) => s.codec_type === "audio"), JSON.stringify(p.streams.map((s) => `${s.codec_type}:${s.width ?? ""}`)));
    check("v1 is 30 fps", vs.r_frame_rate === "30/1", vs.r_frame_rate);
    check("toolbar reads v1", /\bv1\b/.test(await toolbarTag()));
    check("thread has the version card", /v1 is ready/.test(await chat().innerText()));
    check("once v1 is made: neither run-time line is left in the chat or the preview", !/Takes about 20 minutes|About 20 minutes/.test((await chat().innerText()) + (await preview().innerText())));
    check("preview header: Export…", await preview().getByRole("button", { name: "Export…" }).isEnabled());
    // The dock: filmstrip frames, volume, mute and the playhead's keys.
    const tiles = () => preview().locator("canvas").evaluateAll((cs) => ({ n: cs.length, loading: cs.filter((c) => c.classList.contains("shimmer")).length }));
    const strip = await until(async () => {
      const s = await tiles();
      return s.n >= 1 && s.loading === 0 && s;
    }, { timeout: 10_000, what: "filmstrip frames" }).catch(() => tiles());
    check("preview filmstrip draws frames", strip.n >= 1 && strip.loading === 0, JSON.stringify(strip));
    const video = preview().locator("video");
    const volume = preview().getByRole("slider", { name: "Volume" });
    await volume.fill("0.5");
    await sleep(200);
    check("preview volume slider sets the video's volume", (await video.evaluate((el) => el.volume)) === 0.5, await video.evaluate((el) => el.volume));
    await preview().getByRole("button", { name: "Mute", exact: true }).click();
    await sleep(200);
    const muted = await video.evaluate((el) => el.muted);
    await preview().getByRole("button", { name: "Unmute", exact: true }).click();
    await sleep(200);
    check("preview Mute mutes, Unmute restores", muted && (await video.evaluate((el) => !el.muted && el.volume === 0.5)));
    const playhead = preview().getByRole("slider", { name: "Playhead" });
    await playhead.focus();
    await playhead.press("ArrowRight");
    const at = await video.evaluate((el) => el.currentTime);
    check("preview playhead seeks with arrow keys", Math.abs(at - 5) < 0.25, `${at} s`);
    await volume.fill("1");
    const r = runs();
    check("v1 ran Claude once with the full model id", r.length === 1 && r[0].model === "claude-opus-5-5", r.map((x) => x.model).join(","));
    check("v1 ran Claude with --effort high", effortArg(r[0]) === "high", JSON.stringify(r[0]?.argv));
    check("v1 job.json: prompt, no history, no previous, length null, frame none", r[0]?.job?.prompt === PROMPT1 && r[0].job.history.length === 0 && !r[0].job.previous && r[0].job.length === null && r[0].job.options.frame === "none", JSON.stringify(r[0]?.job?.options?.frame));
  },

  async v2() {
    const d0 = await openDemo();
    const n = runs().length;
    const d = await sendAndWait(PROMPT2);
    await shot("07-v2");
    const r = runs();
    const job = r.at(-1)?.job;
    check("v2 ran a fresh Claude process", r.length === n + 1);
    check("v2 job.json: history = [v1 prompt], previous = v1's index.html", job?.history?.join() === PROMPT1 && job.previous === latest(d0).html, JSON.stringify(job?.history));
    check("v2 index.html differs from v1", readFileSync(latest(d).html, "utf8") !== readFileSync(latest(d0).html, "utf8"));
    check("toolbar reads v2", /\bv2\b/.test(await toolbarTag()));
  },

  async images() {
    await openDemo();
    const n = runs().length;
    // Files built in the page, handed to the chat the way the OS hands them over: a drag (dragover, then drop) or a paste.
    const files = (kind) => page.evaluateHandle(async (kind) => {
      const dt = new DataTransfer();
      if (kind === "text") dt.items.add(new File(["notes"], "notes.txt", { type: "text/plain" }));
      else {
        const c = document.createElement("canvas");
        [c.width, c.height] = [320, 200];
        const g = c.getContext("2d");
        g.fillStyle = kind === "paste" ? "#2a7" : "#e64";
        g.fillRect(0, 0, 320, 200);
        dt.items.add(new File([await new Promise((r) => c.toBlob(r, "image/png"))], `${kind}.png`, { type: "image/png" }));
      }
      return dt;
    }, kind);
    const thumbs = () => page.getByRole("list", { name: "Reference images" }).getByRole("img");
    const dataTransfer = await files("drop");
    await chat().dispatchEvent("dragover", { dataTransfer });
    await sleep(200);
    check("dragging files over the chat shows the drop overlay", /Drop images for Claude/.test(await chat().innerText()));
    await shot("07b-drop-overlay");
    await chat().dispatchEvent("drop", { dataTransfer });
    await until(async () => (await thumbs().count()) === 1, { timeout: 5000, what: "dropped image" }).catch(() => {});
    check("a dropped image shows in the composer, the overlay goes", (await thumbs().count()) === 1 && !/Drop images for Claude/.test(await chat().innerText()));
    check("an image without text: Send is off, the prompt asks what it is for", (await sendButton().isDisabled()) && (await composer().getAttribute("placeholder")) === "Say what the images are for…");
    await chat().dispatchEvent("drop", { dataTransfer: await files("text") });
    await sleep(500);
    check("a dropped non-image is refused with a toast", (await thumbs().count()) === 1 && (await page.getByText("Only PNG, JPEG, GIF and WebP images can be added.").count()) === 1);
    const pasted = await files("paste");
    // The save is held for 1.5 s in main (the handler wrapped from the test): with text in the prompt, Send stays off until the picture is in the draft.
    // _invokeHandlers is a private Electron API (electron 44 in package.json): if it moves, the throw below says so.
    await app.evaluate(({ ipcMain }) => {
      const real = ipcMain._invokeHandlers?.get("files:addImage");
      if (!real) throw new Error("files:addImage handler not found");
      ipcMain._invokeHandlers.set("files:addImage", async (...a) => (await new Promise((r) => setTimeout(r, 1500)), real(...a)));
      globalThis.__realAddImage = real;
    });
    try {
      await composer().fill("Use this one");
      await composer().evaluate((el, dt) => el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })), pasted);
      await sleep(300);
      check("Send stays off while an image is still saving", (await thumbs().count()) === 1 && (await sendButton().isDisabled()));
      await until(async () => (await thumbs().count()) === 2, { timeout: 5000, what: "pasted image" }).catch(() => {});
      check("a pasted image is added too", (await thumbs().count()) === 2);
      check("Send turns on once the image is saved", await sendButton().isEnabled());
    } finally {
      await app.evaluate(({ ipcMain }) => ipcMain._invokeHandlers.set("files:addImage", globalThis.__realAddImage));
    }
    await composer().fill("");
    await page.getByRole("button", { name: "Remove reference image 2" }).click();
    check("Remove takes an image out of the draft", (await thumbs().count()) === 1);
    await shot("07c-image-draft");
    const d = await sendAndWait("Use the colours of the attached image for the closing screen.");
    await sleep(500);
    await shot("07d-image-sent");
    const job = runs().at(-1)?.job;
    const sent = d.chat.findLast((m) => m.role === "user");
    check("the image went to Claude: job.json images = the saved png", runs().length === n + 1 && job?.images?.length === 1 && /\/images\/[\w-]+\.png$/.test(job.images[0]) && existsSync(job.images[0]), JSON.stringify(job?.images));
    check("the sent message keeps the image, the thread shows it", sent?.images?.join() === job?.images?.join() && (await chat().getByRole("img", { name: "Reference image 1" }).count()) === 1);
    check("Send clears the composer's images", (await thumbs().count()) === 0);
  },

  async pills() {
    await openDemo();
    const n = runs().length;
    await tab("Video");
    await tools().getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: "9:16" }).click();
    await tools().getByRole("radiogroup", { name: "Frame rate" }).getByRole("radio", { name: "60 fps" }).click();
    check("Frame rate pill reads 60 fps and is yellow", (await pillText("Frame rate")) === "Frame rate 60 fps" && (await yellow("Frame rate")), await pillText("Frame rate"));
    await tab("Captions");
    await tools().getByRole("switch", { name: "Show captions" }).click();
    check("Captions pill reads Off and is yellow", (await pillText("Captions")) === "Captions Off" && (await yellow("Captions")));
    check("after v1: yellow pills turn Send on without text", await sendButton().isEnabled());
    await shot("08-picks");
    const before = await demo();
    await sendButton().click();
    await until(async () => /Rendering v\d/.test(await chat().innerText()), { timeout: 10_000, what: "Rendering vN" });
    check("settings-only Send says no agent runs", /Settings only, no agent runs\./.test(await chat().innerText()));
    check("a live settings-only run says it takes a few minutes", (await chat().innerText()).includes("Settings only, no agent runs. Takes a few minutes."));
    const d = await until(async () => {
      const x = await demo();
      return x.versions.length > before.versions.length && !(await jobsRunning()) && x;
    }, { timeout: 3 * 60_000, every: 700, what: "settings-only version" });
    await shot("09-settings-only");
    check("pills-only Send started no agent process", runs().length === n, `${runs().length} runs`);
    const v = latest(d);
    const vs = ffprobe(v.video).streams.find((s) => s.codec_type === "video");
    check("the 9:16 version is 1080×1920", vs.width === 1080 && vs.height === 1920, `${vs.width}×${vs.height}`);
    check("the 60 fps version is 60 fps", vs.r_frame_rate === "60/1", vs.r_frame_rate);
    check("the render reused the latest index.html", readFileSync(v.html, "utf8") === readFileSync(latest(before).html, "utf8"));
    check("the render carried its assets/", pageAssets(v.html).length === 1 && pageAssets(v.html).every(([, ok]) => ok), JSON.stringify(pageAssets(v.html)));
    check("Send cleared the yellow pills; pills stay", !(await yellow("Captions")) && !(await yellow("Format")) && (await pillText("Format")) === "Format 9:16");
    check("once the settings-only run is done, its card no longer says it takes a few minutes", !(await chat().innerText()).includes("Takes a few minutes."));
    const sent = d.chat.filter((m) => m.role === "user").at(-1);
    check("the pills-only message has no text and the changed pills", sent.text === "" && sent.changed.includes("format") && sent.changed.includes("captions") && sent.changed.includes("fps"), JSON.stringify(sent.changed));
    // Back to 16:9 with captions for the next versions.
    await tools().getByRole("switch", { name: "Show captions" }).click();
    await tab("Video");
    await tools().getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: "16:9" }).click();
  },

  async music() {
    // A 12 s and a 4 s tone (the bundled ffmpeg), and a text file named .mp3.
    const ffmpeg = require("ffmpeg-static");
    const tone = (name, secs) => {
      execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=440:duration=${secs}`, join(out, name)]);
      return join(out, name);
    };
    const [long, short, bad] = [tone("brand-theme.wav", 12), tone("sting.wav", 4), join(out, "notes.mp3")];
    writeFileSync(bad, "These are notes, not audio.");
    /** Add music in the toolbar, answered with `file` (the input isn't in the DOM). */
    const addFile = async (file) => {
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.locator("header").getByRole("button", { name: "Add music" }).click()]);
      await chooser.setFiles(file);
    };
    /** A track's row of Yours (not the one while it's being added). */
    const row = (name) => page.getByRole("main").getByRole("row").filter({ hasText: name }).filter({ hasNotText: "Adding…" });
    const menuOf = async (name, item) => {
      await page.getByRole("main").getByRole("button", { name: `${name} options`, exact: true }).click();
      await page.getByRole("menuitem", { name: item, exact: true }).click();
    };

    await page.evaluate(() => (location.hash = "#/"));
    await page.getByRole("navigation", { name: "Sidebar" }).getByRole("link", { name: /^Music/ }).click();
    await until(async () => page.url().endsWith("#/music"), { timeout: 5000, what: "the Music page" });
    await sleep(300);
    await shot("14a-music-empty");
    const text = await page.locator("main").innerText();
    const libraryTracks = ["Advertising marketing", "Presentation", "Inspiration", "Corporate time", "Technology", "Bright start", "Pulse", "Digital technology", "Corporate ambient", "Medical tech", "Soft focus", "Calm drive", "Traveling", "Down under", "Interview"];
    check("Music page: nothing of yours yet, Add your own music; the library's 15 tracks", /Add your own music/.test(text) && libraryTracks.every((t) => text.includes(t)), "missing: " + libraryTracks.filter((t) => !text.includes(t)).join(", "));
    await addFile(long);
    await until(async () => (await row("brand-theme").count()) === 1, { timeout: 30_000, what: "the added track's row" }).catch(() => {});
    check("an added track is a row of Yours, 0:12 long", (await row("brand-theme").count()) === 1 && /0:12/.test(await row("brand-theme").innerText()), await row("brand-theme").innerText().catch(() => "no row"));
    await addFile(bad);
    const banner = page.getByRole("main").getByRole("alert");
    await until(async () => (await banner.count()) === 1, { timeout: 30_000, what: "the error banner" }).catch(() => {});
    check("a file that isn't audio: a banner says Couldn't read this file", /notes\.mp3 wasn't added\. Couldn't read this file\./.test(await banner.innerText().catch(() => "")), await banner.innerText().catch(() => "no banner"));
    await shot("14b-music-failed");
    await banner.getByRole("button", { name: "Dismiss" }).click();
    check("Dismiss takes the banner away", (await banner.count()) === 0);
    await menuOf("brand-theme", "Rename");
    await page.getByRole("dialog", { name: "Rename track" }).getByRole("textbox", { name: "Track name" }).fill("Brand theme");
    await page.keyboard.press("Enter");
    await until(async () => (await row("Brand theme").count()) === 1, { timeout: 5000, what: "the renamed row" }).catch(() => {});
    check("Rename: the row shows the new name", (await row("Brand theme").count()) === 1);
    await menuOf("Brand theme", "Make default");
    const id = await until(async () => (await db()).settings.defaultMusic, { timeout: 5000, what: "the default saved" }).catch(() => null);
    check("Make default: its row has the Default badge, the default is saved", /Default/.test(await row("Brand theme").innerText()) && /^u-/.test(id ?? ""), id);
    await shot("14c-music");

    // In the demo: listed under Yours, picked, rendered.
    await openDemo();
    await tab("Audio");
    const mine = musicSelect().locator('optgroup[label="Yours"] > option', { hasText: "Brand theme" });
    check("the Audio tab lists it under Yours", (await mine.count()) === 1);
    await musicSelect().selectOption({ label: "Brand theme" });
    check("picking it: the Music pill shows its name and is yellow", (await pillText("Music")) === "Music Brand theme" && (await yellow("Music")), await pillText("Music"));
    await shot("14d-audio-tab");
    const before = (await demo()).versions.length;
    await sendButton().click();
    const d = await until(async () => {
      const x = await demo();
      return x.versions.length > before && !(await jobsRunning()) && x;
    }, { timeout: 3 * 60_000, every: 700, what: "the version with the track" });
    const v = latest(d);
    const streams = ffprobe(v.video).streams.map((x) => x.codec_type);
    check("the settings-only render with it has an audio stream, and its music went in", v.options.music === id && streams.includes("audio") && readFileSync(join(versionDir(d, v.number), "progress.jsonl"), "utf8").includes('"Adding music"'), streams.join());

    // Remove it on the Music page: this demo keeps it.
    await tools().getByRole("link", { name: "Manage music…" }).click();
    await until(async () => page.url().endsWith("#/music"), { timeout: 5000, what: "Manage music… opens the Music page" });
    await menuOf("Brand theme", "Remove…");
    const dialog = page.getByRole("dialog", { name: "Remove “Brand theme”?" });
    check("Remove…: the dialog says 1 demo uses it", /1 demo use/.test(await dialog.innerText()), await dialog.innerText());
    await dialog.getByRole("button", { name: "Remove", exact: true }).click();
    await until(async () => (await row("Brand theme").count()) === 0, { timeout: 5000, what: "the row gone" }).catch(() => {});
    const kept = (await page.evaluate(() => window.replix.music.list())).find((t) => t.id === id);
    check("removed: off the page, the default cleared, its file kept (a demo picks it)", (await row("Brand theme").count()) === 0 && (await db()).settings.defaultMusic === null && kept?.removed === true && existsSync(kept.file));
    Object.assign(state, { removedTrack: kept });
    saveState();
    await openDemo();
    await tab("Audio");
    const picked = await musicSelect().evaluate((el) => el.selectedOptions[0]?.text).catch(() => null);
    check("the demo's Audio tab still shows it, Brand theme (removed), picked", picked === "Brand theme (removed)", picked);
    await shot("14e-removed-in-use");

    // A new demo starts with Advertising marketing again (the default was cleared); then it goes (menus counts the demos).
    await page.evaluate((h) => (location.hash = h), `#/p/${d.projectId}`);
    await sleep(600);
    await page.getByRole("main").getByRole("button", { name: "New demo", exact: true }).click();
    await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()) && !page.url().endsWith(d.id), { what: "the new demo" });
    const newId = page.url().split("/").pop();
    check("a new demo starts with Advertising marketing again", (await pillText("Music")) === "Music Advertising marketing", await pillText("Music"));
    const name = (await until(async () => (await db()).demos.find((x) => x.id === newId), { what: "the new demo saved" })).name;
    await page.evaluate((h) => (location.hash = h), `#/p/${d.projectId}`);
    await sleep(600);
    await page.getByRole("main").getByRole("button", { name: `${name} options`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await until(async () => !(await db()).demos.some((x) => x.id === newId), { what: "the new demo deleted" });

    // A short track loops in the render: its row says so.
    await page.evaluate(() => (location.hash = "#/music"));
    await until(async () => page.url().endsWith("#/music"), { timeout: 5000, what: "the Music page" });
    await addFile(short);
    await until(async () => (await row("sting").count()) === 1, { timeout: 30_000, what: "the short track's row" }).catch(() => {});
    check("a 4 s track's row says loops", /loops/.test(await row("sting").innerText().catch(() => "")), await row("sting").innerText().catch(() => "no row"));
    await shot("14f-music-loops");

    // Added from the Audio tab (the button), it is picked.
    await openDemo();
    await tab("Audio");
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), tools().getByRole("button", { name: "Add music…", exact: true }).click()]);
    await chooser.setFiles(tone("intro.wav", 6));
    await until(async () => (await musicSelect().evaluate((el) => el.selectedOptions[0]?.text).catch(() => null)) === "intro", { timeout: 30_000, what: "the added track picked" }).catch(() => {});
    const added = await musicSelect().evaluate((el) => el.selectedOptions[0]?.text);
    check("a track added from the Audio tab is picked: the select and the Music pill show it", added === "intro" && (await pillText("Music")) === "Music intro" && (await yellow("Music")), `${added} | ${await pillText("Music")}`);
    await shot("14g-audio-added");
    await openDemo();
  },

  async length() {
    await openDemo();
    const n = runs().length;
    await tab("Video");
    await tools().getByRole("radiogroup", { name: "Length" }).getByRole("radio", { name: "30s" }).click();
    check("Length pill reads 30s and is yellow", (await pillText("Length")) === "Length 30s" && (await yellow("Length")));
    const next = (await demo()).versions.length + 1;
    await sendButton().click();
    await until(async () => (await chat().innerText()).includes(`Making v${next}`), { timeout: 10_000, what: `Making v${next}` });
    const d = await until(async () => {
      const x = await demo();
      return runs().length > n && !(await jobsRunning()) && x.chat.at(-1).role === "version" && x;
    }, { timeout: 3 * 60_000, every: 700, what: "length version" });
    await shot("10-length");
    const job = runs().at(-1).job;
    check("a Length-only Send runs Claude with an empty prompt and the target", runs().length === n + 1 && job.prompt === "" && job.length === 30 && job.changed.includes("length"), JSON.stringify({ prompt: job.prompt, length: job.length }));
    const onDisk = JSON.parse(readFileSync(join(versionDir(d, latest(d).number), "job.json"), "utf8"));
    check("job.json on disk has length 30", onDisk.length === 30);
    check("the retimed version is within 10% of 30 s", Math.abs(latest(d).duration - 30) <= 3, `${latest(d).duration.toFixed(2)} s`);
    // A custom length is clamped to 5–300 when the field loses focus.
    const custom = tools().getByLabel("Custom length");
    await custom.fill("400");
    await custom.press("Tab");
    check("a custom length is clamped to 300", (await custom.inputValue()) === "300" && (await pillText("Length")) === "Length 300s", await custom.inputValue());
    await tools().getByRole("radiogroup", { name: "Length" }).getByRole("radio", { name: "Auto" }).click();
  },

  async model() {
    await openDemo();
    await modelButton().click();
    await shot("11-model-menu");
    const menu = await page.getByRole("dialog", { name: /^Model: / }).innerText();
    check("model menu lists Fable, Opus, Sonnet, Haiku with descriptions and the footer",
      /Fable 5\.1[\s\S]*Deepest[\s\S]*Opus 5\.5[\s\S]*Most capable[\s\S]*Sonnet 5\.5[\s\S]*Faster[\s\S]*Haiku 5\.5[\s\S]*Fastest[\s\S]*Runs in your Claude Code/.test(menu), menu.replace(/\n/g, " | "));
    // One tagged item in the open menu, and it's the named one.
    const tagged = async (name) => (await page.getByRole("menuitemradio", { name: /Recommended/ }).count()) === 1 && (await page.getByRole("menuitemradio", { name }).count()) === 1;
    const modelTag = await tagged(/^Opus 5\.5\s*Recommended/);
    await page.getByRole("menuitemradio", { name: /Sonnet 5\.5/ }).click();
    await effortButton().click();
    await shot("11b-effort-menu");
    const efforts = await page.locator(".rx-menu:popover-open").innerText(); // the menu and its header
    check("effort menu lists Low…Max with descriptions, High checked",
      /^Effort\s+Low\s+Quick pass, fewest tokens\.\s+Medium\s+Balanced\.\s+High\s+Recommended\s+Default\. Careful plans\.\s+Extra high\s+Slower, more thorough\.\s+Max\s+Deepest\. Uses the most plan\.$/.test(efforts.trim())
        && (await page.getByRole("menuitemradio", { checked: true, name: /^High/ }).count()) === 1, efforts.replace(/\n/g, " | "));
    check("only Opus 5.5 and High carry the Recommended tag", modelTag && (await tagged(/^High\s*Recommended/)));
    await page.getByRole("menuitemradio", { name: /^Extra high/ }).click();
    check("effort pill reads Extra high (Extra high effort to screen readers)", (await effortButton().innerText()).trim() === "Extra high" && (await effortButton().getAttribute("aria-label")) === "Extra high effort");
    const n = runs().length;
    await sendAndWait("Make the title card say Tasks.");
    check("the picked model's full id reaches the CLI", runs().length === n + 1 && runs().at(-1).model === "claude-sonnet-5-5", runs().at(-1)?.model);
    check("the picked effort reaches the CLI as --effort xhigh", runs().length === n + 1 && effortArg(runs().at(-1)) === "xhigh", JSON.stringify(runs().at(-1)?.argv));
    check("the model is stored per demo and remembered", (await demo()).model === "claude-sonnet-5-5" && (await db()).settings.model === "claude-sonnet-5-5");
    check("the effort is stored per demo and remembered", (await demo()).effort === "xhigh" && (await db()).settings.effort === "xhigh");
    const d = await demo();
    const start = (i) => page.evaluate(async (i) => {
      try {
        await window.replix.jobs.start("make", i);
        return false;
      } catch {
        return true;
      }
    }, i);
    const input = { projectId: d.projectId, demoId: d.id, runId: "x", version: 99, folder: target, prompt: "x", history: [], previous: null, options: d.options, changed: [], model: "claude-opus-5-5", effort: "high", style: "walkthrough" };
    check("jobs:start rejects a model that isn't a plain id", (await start({ ...input, model: "-c x=1" })) && (await start({ ...input, model: "" })) && (await start({ ...input, model: 7 })));
    check("jobs:start rejects an unknown effort", await start({ ...input, effort: "ultra" }));
    check("jobs:start rejects an unknown style", await start({ ...input, style: "../x" }));
    await modelButton().click();
    await page.getByRole("menuitemradio", { name: /Opus 5\.5/ }).click();
    await effortButton().click();
    await page.getByRole("menuitemradio", { name: /^High/ }).click();
  },

  async fail() {
    const d0 = await openDemo();
    writeFileSync(failOnce, "");
    const n = d0.versions.length;
    await tools().getByRole("tab", { name: "Audio" }).click();
    await musicSelect().selectOption({ label: "Calm drive (calm)" });
    await composer().fill("Add a pricing screen.");
    await sendButton().click();
    await until(async () => (await chat().getByRole("button", { name: "Try again" }).count()) > 0, { timeout: 60_000, what: "error card" });
    await shot("12-failed");
    const d1 = await demo();
    check("a failed run shows Couldn't make vN with Try again", /Couldn.t make v\d/.test(await chat().innerText()));
    check("a failed run adds no version", d1.versions.length === n && new RegExp(`\\bv${n}\\b`).test(await toolbarTag()));
    const failed = runs().at(-1).job;
    await chat().getByRole("button", { name: "Try again" }).click();
    const d = await until(async () => {
      const x = await demo();
      return x.versions.length > n && !(await jobsRunning()) && x;
    }, { timeout: 3 * 60_000, every: 700, what: "retried version" });
    const retried = runs().at(-1).job;
    check("Try again re-sends the same message and options", retried.prompt === failed.prompt && JSON.stringify(retried.options) === JSON.stringify(failed.options) && retried.options.music === "calm-drive");
    check("Try again makes the version", latest(d).number === n + 1);
    await shot("13-retried");
  },

  async stop() {
    const d0 = await openDemo();
    const n = d0.versions.length + 1;
    const stopIn = (where, name) => where.getByRole("button", { name, exact: true });
    /** Send with the fake set to hang after 2 steps; waits for the job too (a Stop before it starts finds nothing to stop). */
    const sendHanging = async (text, name) => {
      writeFileSync(hangOnce, "");
      await composer().fill(text);
      await sendButton().click();
      await stopIn(chat(), name).waitFor({ timeout: 10_000 });
      await until(async () => (await jobsRunning()) > 0, { timeout: 10_000, what: "the job" });
      // A stop before fake-claude takes the file would leave it for the next run (Try again), which would hang.
      await until(async () => !existsSync(hangOnce), { timeout: 10_000, what: "fake-claude to take the hang file" });
    };
    const stoppedCard = (v) => until(async () => (await chat().innerText()).includes(`You stopped v${v}.`), { timeout: 30_000, what: `You stopped v${v}.` });
    const versionAfter = (count, what) => until(async () => {
      const x = await demo();
      return x.versions.length > count && !(await jobsRunning()) && x;
    }, { timeout: 3 * 60_000, every: 700, what });

    // 1–3: Stop on the run card.
    await sendHanging("Add a pricing screen after the task list.", `Stop making v${n}`);
    await shot("17-stop-running");
    check("while making: the run card has Stop making vN", await stopIn(chat(), `Stop making v${n}`).isVisible());
    check("while making: Send is off", await sendButton().isDisabled());
    // The fake dies at once on SIGTERM, so Stopping… may last only a few ms: the DOM is watched from before the click.
    const button = stopIn(chat(), `Stop making v${n}`);
    await button.evaluate((el) => {
      window.__sawStopping = false;
      new MutationObserver((_, mo) => {
        if (!el.textContent.includes("Stopping…")) return;
        window.__sawStopping = true;
        mo.disconnect();
      }).observe(el, { subtree: true, childList: true, characterData: true });
    });
    await button.click();
    check("Stop reads Stopping… right after the click", await page.evaluate(() => window.__sawStopping));
    check("Stop puts focus in the prompt box", await page.evaluate(() => document.activeElement?.id === "composer"));
    await stoppedCard(n);
    await shot("18-stopped");
    const text = await chat().innerText();
    check("the stopped card: You stopped vN, nothing saved, vN-1 still the latest, Try again",
      text.includes(`Nothing was saved. v${n - 1} is still the latest.`) && (await chat().getByRole("button", { name: "Try again" }).count()) === 1, text.slice(-160).replace(/\n+/g, " | "));
    check("a stopped run isn't a failure (no Couldn't make)", !new RegExp(`Couldn.t make v${n}\\b`).test(text));
    const d1 = await demo();
    check("a stopped run adds no version", !d1.versions.some((v) => v.number === n) && new RegExp(`\\bv${n - 1}\\b`).test(await toolbarTag()));
    check("after a stop: the model and effort menus are on", (await modelButton().isEnabled()) && (await effortButton().isEnabled()));
    check("a stop leaves no fake-claude process", procs("fake-claude.mjs").length === 0, procs("fake-claude.mjs").join(" | "));

    // 4: Try again makes the same version number.
    await chat().getByRole("button", { name: "Try again" }).click();
    let d = await versionAfter(d1.versions.length, `v${n}`);
    check("Try again after a stop makes vN", latest(d).number === n && d.chat.at(-1).role === "version");

    // 5: Ctrl+. while typing.
    await sendHanging("Show the empty task list first.", `Stop making v${n + 1}`);
    await composer().press("ControlOrMeta+."); // ⌘. on macOS
    await stoppedCard(n + 1);
    check("Ctrl+. in the prompt box stops the run", (await demo()).chat.at(-1)?.stopped === true);
    await chat().getByRole("button", { name: "Try again" }).click();
    d = await versionAfter(d.versions.length, `v${n + 1}`);
    check("Try again after Ctrl+. makes it", latest(d).number === n + 1);

    // 6: a settings-only render.
    await tab("Video");
    const zoom = tools().getByRole("switch", { name: "Auto zoom" });
    await zoom.click();
    await sendButton().click();
    await stopIn(chat(), `Stop rendering v${n + 2}`).waitFor({ timeout: 10_000 });
    await until(async () => (await jobsRunning()) > 0, { timeout: 10_000, what: "the render job" });
    await stopIn(chat(), `Stop rendering v${n + 2}`).click();
    await stoppedCard(n + 2);
    await shot("19-stopped-render");
    check("Stop rendering vN: the stopped card", (await demo()).chat.at(-1)?.stopped === true);
    check("a stopped render leaves no --replix-render process", procs("--replix-render").length === 0, procs("--replix-render").join(" | "));
    await zoom.click();
    d = await sendAndWait("");
    check("the render sent again makes it", latest(d).number === n + 2 && d.chat.at(-1).role === "version");

    // 7: stopping v1 of a new demo, from the preview.
    await page.evaluate((h) => (location.hash = h), `#/p/${d.projectId}`);
    await sleep(600);
    await page.getByRole("main").getByRole("button", { name: "New demo", exact: true }).click();
    await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()) && !page.url().endsWith(d.id), { what: "the new demo" });
    const newId = page.url().split("/").pop();
    await sendHanging(PROMPT1, "Stop making v1");
    check("making v1: the preview has Making v1… and Stop making v1",
      /Making v1…/.test(await preview().innerText()) && (await stopIn(preview(), "Stop making v1").isVisible()));
    await shot("20-stop-v1-preview");
    await stopIn(preview(), "Stop making v1").click();
    await stoppedCard(1);
    const t1 = await chat().innerText();
    check("a stopped v1: Nothing was saved. without still the latest", t1.includes("Nothing was saved.") && !t1.includes("still the latest"));
    check("after a stopped v1 the preview reads Your video will play here.", /Your video will play here\./.test(await preview().innerText()));
    const name = (await db()).demos.find((x) => x.id === newId).name;
    await page.evaluate((h) => (location.hash = h), `#/p/${d.projectId}`);
    await sleep(600);
    await page.getByRole("main").getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await until(async () => !(await db()).demos.some((x) => x.id === newId), { what: "the new demo deleted" });
    await openDemo();
  },

  async style() {
    const d0 = await openDemo();
    const projectPage = async () => {
      await page.evaluate((h) => (location.hash = h), `#/p/${d0.projectId}`);
      await sleep(600);
    };
    const open = async (id) => {
      await page.evaluate((h) => (location.hash = h), `#/p/${d0.projectId}/d/${id}`);
      await sleep(800);
    };
    const newDemo = async () => {
      await projectPage();
      const ids = new Set((await db()).demos.map((x) => x.id));
      await page.getByRole("main").getByRole("button", { name: "New demo", exact: true }).click();
      await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()) && !ids.has(page.url().split("/").pop()), { what: "a new demo" });
      await sleep(500);
      return page.url().split("/").pop();
    };
    const cards = () => chat().getByRole("radiogroup", { name: "Style" });
    const card = (name) => cards().getByRole("radio", { name, exact: true });
    const checked = async () => (await cards().getByRole("radio", { checked: true }).getAttribute("aria-label")) ?? "";
    const nextRun = (n) => until(async () => runs().length > n && runs().at(-1), { timeout: 10_000, what: "the fake's run" });
    const ended = () => until(async () => !(await jobsRunning()) && (await chat().getByRole("button", { name: /^Stop / }).count()) === 0, { timeout: 3 * 60_000, every: 700, what: "the run to end" });
    const idleUntil = (id, what) => until(async () => {
      const x = (await db()).demos.find((y) => y.id === id);
      return x && !(await jobsRunning()) && x.chat.at(-1)?.role !== "run" && x;
    }, { timeout: 3 * 60_000, every: 700, what });

    // 1: a new demo shows the cards, Polished picked; a pick survives leaving the page.
    const pickedId = await newDemo();
    await shot("21-style-new");
    check("new demo: the line asks to pick a style", (await chat().innerText()).includes("What video do you want? Pick a style, then describe what it should show."));
    check("new demo: three style cards, Polished checked (the default style)", (await cards().getByRole("radio").count()) === 3 && (await checked()) === "Polished walkthrough" && (await db()).demos.find((x) => x.id === pickedId)?.style === "polished", await checked());
    check("new demo: only the checked card is a Tab stop", (await card("Polished walkthrough").getAttribute("tabindex")) === "0" && (await card("Walkthrough").getAttribute("tabindex")) === "-1");
    await card("Polished walkthrough").focus();
    await page.keyboard.press("ArrowUp");
    check("arrow keys move and pick", (await checked()) === "Walkthrough" && (await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "Walkthrough");
    await card("Walkthrough").click();
    await projectPage();
    await open(pickedId);
    check("a picked style survives leaving the demo", (await checked()) === "Walkthrough" && (await db()).demos.find((x) => x.id === pickedId)?.style === "walkthrough", await checked());

    // The browser's two outside hosts (a reference video's player and its thumbnail) are answered here: no check needs the network.
    const outside = ["https://www.youtube-nocookie.com/**", "https://i.ytimg.com/**"];
    await page.route(outside[0], (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>player</title>" }));
    await page.route(outside[1], (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' }));

    // 1b: the composer's Style control and its menu; the browser (Browse, ⌘/); a star puts a Favourites section in the menu.
    const styleMenu = () => page.getByRole("menu", { name: /^Style: / });
    const browser = () => page.getByRole("dialog", { name: "Choose a style" });
    const styles = () => browser().getByRole("radiogroup", { name: "Styles" }).getByRole("radio");
    const favorites = async () => (await db()).settings.favoriteStyles;
    const shortcut = /(Ctrl\+\/|⌘\/)$/;
    check("the composer's Style control reads Walkthrough, first in the bar",
      (await styleButton().getAttribute("aria-label")) === "Style: Walkthrough" && (await styleButton().innerText()).trim() === "Walkthrough"
        && /^Model: /.test(await styleButton().evaluate((el) => el.nextElementSibling?.nextElementSibling?.getAttribute("aria-label") ?? "")));
    await styleButton().click();
    await shot("21b-style-menu");
    const menuText = (await styleMenu().innerText()).trim();
    check("Style menu, no favourites: Recent (Walkthrough), the star note, then Browse all 10 styles… with its shortcut",
      /^Recent\s+Walkthrough\s+Clicks through the flow in your app, step by step\.\s+Star a style in the browser to keep it at the top here\.\s+Browse all 10 styles…/.test(menuText) && shortcut.test(menuText), menuText.replace(/\n/g, " | "));
    await page.keyboard.press("Escape");
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await shot("21c-style-browser");
    check("Browse opens Choose a style: one card per style, the demo's style selected",
      (await styles().count()) === 10 && (await browser().getByRole("radio", { checked: true }).getAttribute("aria-label")) === "Walkthrough");
    // The reference video: the cards' length chips, the detail column's Inspired by row, the theater and the way back.
    // The player is never asked to play: its host answers with an empty page.
    const theater = () => page.getByRole("dialog", { name: "Airy explainer" });
    const inspired = () => browser().getByRole("button", { name: /^Watch the reference video: / });
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
    const lengths = await styles().evaluateAll((els) => els.map((el) => el.textContent.match(/\d:\d\d/)?.[0] ?? "-").join(" "));
    check("ten cards, six with their reference video's length", lengths === "- - 0:33 - - 1:14 0:20 1:03 1:22 1:04", lengths);
    check("Walkthrough has no reference: no Inspired by", (await browser().getByText("Inspired by").count()) === 0);
    await browser().getByRole("radio", { name: "Airy explainer", exact: true }).click();
    const rowText = (await inspired().innerText().catch(() => "")).replace(/\s+/g, " ").trim();
    check("Airy explainer has an Inspired by row: the video's title, What a Story · 1:14",
      (await browser().getByRole("heading", { name: "Inspired by", exact: true }).count()) === 1 && /^SaaS Explainer Video for YC AI Startup .* What a Story · 1:14$/.test(rowText), rowText);
    await inspired().click();
    await theater().waitFor({ timeout: 2000 }).catch(() => {});
    await sleep(300);
    await shot("21d-style-theater");
    const src = (await theater().locator("iframe").getAttribute("src").catch(() => "")) ?? "";
    check("the row opens a dialog headed Airy explainer with the video's YouTube player, focus on Back to styles",
      (await theater().getByRole("heading", { name: "Airy explainer", exact: true }).count()) === 1 && src.includes("youtube-nocookie.com/embed/PTr5T87ViW4") && (await focused()) === "Back to styles", `${src} | ${await focused()}`);
    await theater().getByRole("button", { name: "Back", exact: true }).click();
    await sleep(300);
    check("Back returns to the grid: Airy explainer still checked, the player gone, focus on the row",
      (await browser().getByRole("radio", { checked: true }).getAttribute("aria-label")) === "Airy explainer" && (await page.locator("iframe").count()) === 0 && (await focused()).startsWith("Watch the reference video: "), await focused());
    await inspired().click();
    await theater().waitFor({ timeout: 2000 }).catch(() => {});
    await page.keyboard.press("Escape");
    await sleep(300);
    check("Esc in the theater goes back to the grid, not out of the browser", (await browser().isVisible()) && (await browser().getByRole("radio", { checked: true }).getAttribute("aria-label")) === "Airy explainer" && (await page.locator("iframe").count()) === 0);
    await browser().getByRole("radio", { name: "Walkthrough", exact: true }).click();
    await browser().getByRole("radio", { name: "Polished walkthrough", exact: true }).click();
    await browser().getByRole("button", { name: "Favourite", exact: true }).click();
    check("starring a style saves favoriteStyles", (await browser().getByRole("button", { name: "Favourite", exact: true }).getAttribute("aria-pressed")) === "true" && JSON.stringify(await favorites()) === '["polished"]', JSON.stringify(await favorites()));
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("Use this style closes the browser and sets the style", !(await browser().isVisible()) && (await styleButton().getAttribute("aria-label")) === "Style: Polished" && (await checked()) === "Polished walkthrough");
    await styleButton().click();
    const favText = (await styleMenu().innerText()).trim();
    check("the star puts a Favourites section at the top of the Style menu, no note",
      /^Favourites\s+Polished walkthrough\s+The same flow[^\n]*\s+Recent\s+Walkthrough[\s\S]*Browse all 10 styles…/.test(favText) && !favText.includes("Star a style")
        && (await page.getByRole("menuitemradio", { checked: true }).count()) === 1 && /^Polished walkthrough/.test((await page.getByRole("menuitemradio", { checked: true }).innerText()).trim()), favText.replace(/\n/g, " | "));
    await page.getByRole("menuitemradio", { name: /^Walkthrough/ }).click();
    check("the Style menu picks a style", (await styleButton().getAttribute("aria-label")) === "Style: Walkthrough" && (await checked()) === "Walkthrough" && (await db()).demos.find((x) => x.id === pickedId)?.style === "walkthrough", await checked());
    await styleButton().click();
    await page.getByRole("menuitemradio", { name: /^Polished walkthrough/ }).click();
    check("the Favourites row picks Polished again", (await styleButton().getAttribute("aria-label")) === "Style: Polished" && (await checked()) === "Polished walkthrough" && (await db()).demos.find((x) => x.id === pickedId)?.style === "polished", await checked());
    await composer().press("ControlOrMeta+/"); // ⌘/ on macOS
    check("Ctrl+/ (⌘/) opens the browser", await browser().waitFor({ timeout: 2000 }).then(() => true, () => false));
    // Unstarred again, so the phase can run again on this profile.
    await browser().getByRole("button", { name: "Favourite", exact: true }).click();
    await until(async () => JSON.stringify(await favorites()) === "[]", { timeout: 5000, what: "favoriteStyles empty" });
    await browser().getByRole("button", { name: "Close", exact: true }).click();
    check("Close closes the browser", !(await browser().isVisible()));

    // 2: Send runs the polished skill; no cards while it runs; the message has a Style pill.
    let n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    await until(async () => /Making v1/.test(await chat().innerText()), { timeout: 10_000, what: "Making v1" });
    check("while making v1: no style cards", (await cards().count()) === 0);
    check("while making v1: the Style control is off", await styleButton().isDisabled());
    const sentPill = chat().getByRole("group", { name: "Sent with this message" }).locator(":scope > span").first();
    check("the sent message starts with a Style Polished pill", (await sentPill.locator(".sr-only").textContent()) === "Style: Polished"
      && (await sentPill.evaluate((el) => getComputedStyle(el).borderTopColor)) !== "rgb(245, 197, 66)");
    await shot("22-style-making");
    let r = await nextRun(n);
    check("the polished skill runs: /create-polished-demo-video <job.json>", r.prompt.startsWith("/create-polished-demo-video ") && r.skill === "create-polished-demo-video", r.prompt);
    check("its job.json: style polished and a reply path", r.job?.style === "polished" && typeof r.job.reply === "string" && r.job.reply.endsWith(join("v1", "reply.txt")), JSON.stringify({ style: r.job?.style, reply: r.job?.reply }));
    check("only that skill is installed", readdirSync(join(userData, "projects", d0.projectId, ".claude", "skills")).join() === "create-polished-demo-video");

    // 3: after v1 the style is a tag, never a control.
    const t = await idleUntil(pickedId, "polished v1");
    await sleep(500);
    await shot("23-style-v1");
    check("polished v1 is made", t.versions.length === 1, t.chat.at(-1)?.text ?? "");
    check("the version card has the Polished tag", /^v1 · \d+:\d\d · 16:9\s+Polished$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()));
    check("after v1: no style cards", (await cards().count()) === 0);
    const locked = chat().locator('[title="A demo keeps the style of its first version. Start a new demo for another style."]');
    check("after v1: the Style control is static locked text", (await styleButton().count()) === 0 && (await locked.locator("span[aria-hidden=true]").innerText()).trim() === "Polished" && (await locked.getByText("Style: Polished, locked").count()) === 1);
    const line = await chat().innerText();
    check("after v1: the opening line no longer asks to pick a style", line.includes("What video do you want? Describe what it should show.") && !line.includes("Pick a style"));
    await projectPage();
    const demoCard = () => page.locator(`a[href="#/p/${d0.projectId}/d/${pickedId}"]`);
    check("the project page card shows v1 and Polished", /\bv1\s+Polished\b/.test(await demoCard().innerText()), (await demoCard().innerText()).replace(/\n+/g, " | "));
    await shot("24-style-project");

    // 4: a failed v1 brings the cards back; Try again uses the style picked now.
    const retriedId = await newDemo();
    writeFileSync(failOnce, "");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    await until(async () => (await chat().getByRole("button", { name: "Try again" }).count()) > 0, { timeout: 60_000, what: "error card" });
    await shot("25-style-failed");
    check("the failed v1 ran the default style's skill (polished)", runs().at(-1)?.prompt.startsWith("/create-polished-demo-video "), runs().at(-1)?.prompt);
    const text = await chat().innerText();
    check("after a failed v1: the cards are back, labelled Style, Polished checked", (await cards().isVisible()) && (await checked()) === "Polished walkthrough" && /Couldn.t make v1\.[\s\S]*Try again[\s\S]*Style\s+Polished walkthrough/.test(text));
    const order = await cards().getByRole("radio").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    check("the cards suggest the recent styles first: Polished walkthrough (just made), Walkthrough, then Launch video", order.join() === "Polished walkthrough,Walkthrough,Launch video", order.join());
    check("after a failed v1: the opening line isn't repeated", text.split("What video do you want?").length === 2);
    await card("Walkthrough").click();
    n = runs().length;
    await chat().getByRole("button", { name: "Try again" }).click();
    r = await nextRun(n);
    check("Try again runs the style picked now: /create-product-demo-video", r.prompt.startsWith("/create-product-demo-video ") && r.job?.style === "walkthrough", r.prompt);
    const p = await idleUntil(retriedId, "walkthrough v1");
    check("walkthrough v1 is made", p.versions.length === 1 && p.style === "walkthrough", p.chat.at(-1)?.text ?? "");

    // 4b: a launch video runs its own skill; its page moves its own camera, so its Video tab has no Auto zoom switch.
    const launchId = await newDemo();
    await card("Launch video").click();
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the launch skill runs: /create-launch-demo-video <job.json>", r.prompt.startsWith("/create-launch-demo-video ") && r.skill === "create-launch-demo-video" && r.job?.style === "launch", r.prompt);
    const lv = await idleUntil(launchId, "launch v1");
    await sleep(500);
    check("launch v1 is made, with the Launch tag", lv.versions.length === 1 && lv.style === "launch" && /\sLaunch$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), lv.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("a launch demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("A launch video moves its own camera."));
    await shot("25b-style-launch");

    // 4c: a spotlight video (the fourth style, picked in the browser) runs its own skill; its page moves its camera too.
    const spotlightId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Spotlight", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Spotlight", (await styleButton().getAttribute("aria-label")) === "Style: Spotlight" && (await db()).demos.find((x) => x.id === spotlightId)?.style === "spotlight");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the spotlight skill runs: /create-spotlight-demo-video <job.json>", r.prompt.startsWith("/create-spotlight-demo-video ") && r.skill === "create-spotlight-demo-video" && r.job?.style === "spotlight", r.prompt);
    const sv = await idleUntil(spotlightId, "spotlight v1");
    await sleep(500);
    check("spotlight v1 is made, with the Spotlight tag", sv.versions.length === 1 && sv.style === "spotlight" && /\sSpotlight$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), sv.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("a spotlight demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("A spotlight video moves its own camera."));
    await shot("25c-style-spotlight");

    // 4d: a neon promo (the fifth style, picked in the browser) runs its own skill; its page moves its camera too.
    const neonId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Neon promo", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Neon promo", (await styleButton().getAttribute("aria-label")) === "Style: Neon" && (await db()).demos.find((x) => x.id === neonId)?.style === "neon");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the neon skill runs: /create-neon-demo-video <job.json>", r.prompt.startsWith("/create-neon-demo-video ") && r.skill === "create-neon-demo-video" && r.job?.style === "neon", r.prompt);
    const nv = await idleUntil(neonId, "neon v1");
    await sleep(500);
    check("neon v1 is made, with the Neon tag", nv.versions.length === 1 && nv.style === "neon" && /\sNeon$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), nv.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("a neon demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("A neon promo moves its own camera."));
    await shot("25d-style-neon");

    // 4e: an airy explainer (the sixth style, picked in the browser) runs its own skill; its page moves its camera too.
    const airyId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Airy explainer", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Airy explainer", (await styleButton().getAttribute("aria-label")) === "Style: Airy" && (await db()).demos.find((x) => x.id === airyId)?.style === "airy");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the airy skill runs: /create-airy-demo-video <job.json>", r.prompt.startsWith("/create-airy-demo-video ") && r.skill === "create-airy-demo-video" && r.job?.style === "airy", r.prompt);
    const av = await idleUntil(airyId, "airy v1");
    await sleep(500);
    check("airy v1 is made, with the Airy tag", av.versions.length === 1 && av.style === "airy" && /\sAiry$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), av.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("an airy demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("An airy explainer moves its own camera."));
    await shot("25e-style-airy");

    // 4f: an aurora teaser (the seventh style, picked in the browser) runs its own skill; its page moves its camera too.
    const auroraId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Aurora teaser", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Aurora teaser", (await styleButton().getAttribute("aria-label")) === "Style: Aurora" && (await db()).demos.find((x) => x.id === auroraId)?.style === "aurora");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the aurora skill runs: /create-aurora-demo-video <job.json>", r.prompt.startsWith("/create-aurora-demo-video ") && r.skill === "create-aurora-demo-video" && r.job?.style === "aurora", r.prompt);
    const uv = await idleUntil(auroraId, "aurora v1");
    await sleep(500);
    check("aurora v1 is made, with the Aurora tag", uv.versions.length === 1 && uv.style === "aurora" && /\sAurora$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), uv.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("an aurora demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("An aurora teaser moves its own camera."));
    await shot("25f-style-aurora");

    // 4g: a halo launch (the eighth style, picked in the browser) runs its own skill; its page moves its camera too.
    const haloId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Halo launch", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Halo launch", (await styleButton().getAttribute("aria-label")) === "Style: Halo" && (await db()).demos.find((x) => x.id === haloId)?.style === "halo");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the halo skill runs: /create-halo-demo-video <job.json>", r.prompt.startsWith("/create-halo-demo-video ") && r.skill === "create-halo-demo-video" && r.job?.style === "halo", r.prompt);
    const hv = await idleUntil(haloId, "halo v1");
    await sleep(500);
    check("halo v1 is made, with the Halo tag", hv.versions.length === 1 && hv.style === "halo" && /\sHalo$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), hv.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("a halo demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("A halo launch moves its own camera."));
    await shot("25g-style-halo");

    // 4h: a kinetic tour (the ninth style, picked in the browser) runs its own skill; its page moves its camera too.
    const kineticId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Kinetic tour", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Kinetic tour", (await styleButton().getAttribute("aria-label")) === "Style: Kinetic" && (await db()).demos.find((x) => x.id === kineticId)?.style === "kinetic");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the kinetic skill runs: /create-kinetic-demo-video <job.json>", r.prompt.startsWith("/create-kinetic-demo-video ") && r.skill === "create-kinetic-demo-video" && r.job?.style === "kinetic", r.prompt);
    const kv = await idleUntil(kineticId, "kinetic v1");
    await sleep(500);
    check("kinetic v1 is made, with the Kinetic tag", kv.versions.length === 1 && kv.style === "kinetic" && /\sKinetic$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), kv.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("a kinetic demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("A kinetic tour moves its own camera."));
    await shot("25h-style-kinetic");

    // 4i: a sky story (the tenth style, picked in the browser) runs its own skill; its page moves its camera too.
    const skyId = await newDemo();
    await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
    await browser().waitFor();
    await browser().getByRole("radio", { name: "Sky story", exact: true }).click();
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("the browser picks Sky story", (await styleButton().getAttribute("aria-label")) === "Style: Sky" && (await db()).demos.find((x) => x.id === skyId)?.style === "sky");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    r = await nextRun(n);
    check("the sky skill runs: /create-sky-demo-video <job.json>", r.prompt.startsWith("/create-sky-demo-video ") && r.skill === "create-sky-demo-video" && r.job?.style === "sky", r.prompt);
    const skv = await idleUntil(skyId, "sky v1");
    await sleep(500);
    check("sky v1 is made, with the Sky tag", skv.versions.length === 1 && skv.style === "sky" && /\sSky$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), skv.chat.at(-1)?.text ?? "");
    check("sky v1 starts with the skeleton's sky photo in its assets/", existsSync(join(dirname(skv.versions[0].html), "assets", "sk-sky.jpg")), skv.versions[0].html);
    await pill("Format").click();
    await sleep(500);
    check("a sky demo's Video tab: a camera note, no Auto zoom switch", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("A sky story moves its own camera."));
    await shot("25i-style-sky");

    // 5: asking a made demo for another style: the skill's reply is the error card, no new version.
    await open(pickedId);
    writeFileSync(replyOnce, "");
    n = runs().length;
    await composer().fill("make this a walkthrough instead");
    await sendButton().click();
    await until(async () => (await chat().getByRole("button", { name: "Try again" }).count()) > 0, { timeout: 60_000, what: "error card" });
    await ended();
    await shot("26-style-reply");
    r = runs().at(-1);
    const reply = existsSync(r?.job?.reply ?? "") ? readFileSync(r.job.reply, "utf8").trim() : "";
    check("the reply run is the polished skill", runs().length === n + 1 && r.job.style === "polished" && r.prompt.startsWith("/create-polished-demo-video "));
    check("the error card: Couldn't make v2. and the reply as its detail", !!reply && /Couldn.t make v2\./.test(await chat().innerText()) && (await chat().getByText(reply, { exact: true }).count()) === 1, reply);
    const t2 = (await db()).demos.find((x) => x.id === pickedId);
    check("the reply makes no v2", t2.versions.length === 1 && t2.style === "polished");

    // The project goes back to its one demo (menus counts them).
    await projectPage();
    for (const id of [pickedId, retriedId, launchId, spotlightId, neonId, airyId, auroraId, haloId, kineticId, skyId]) {
      const name = (await db()).demos.find((x) => x.id === id).name;
      await page.getByRole("main").getByRole("button", { name: `${name} options`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await until(async () => !(await db()).demos.some((x) => x.id === id), { what: `${name} deleted` });
    }
    for (const url of outside) await page.unroute(url);
    await openDemo();
  },

  // Tools › Video › Frame on a new demo (made from the new skeletons: the fake won't convert a page made before frames).
  async frame() {
    await page.evaluate((h) => (location.hash = h), `#/p/${state.projectId}`);
    await sleep(600);
    const ids = new Set((await db()).demos.map((x) => x.id));
    await page.getByRole("main").getByRole("button", { name: "New demo", exact: true }).click();
    await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()) && !ids.has(page.url().split("/").pop()), { what: "a new demo" });
    await sleep(500);
    const id = page.url().split("/").pop();
    const mine = async () => (await db()).demos.find((x) => x.id === id);
    const group = () => tools().getByRole("radiogroup", { name: "Frame", exact: true }); // not "Frame rate"
    const card = (name) => group().getByRole("radio", { name });
    const checked = async () => (await group().getByRole("radio", { checked: true }).innerText()).trim();
    const previewText = () => preview().innerText();
    const sampleOf = (frame) => `Sample · Polished walkthrough · ${frame} · your video will look like this`;
    const format = (f) => tools().getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: f }).click();
    const browse = async (name) => {
      await chat().getByRole("button", { name: "Browse all 10 styles", exact: true }).click();
      const b = page.getByRole("dialog", { name: "Choose a style" });
      await b.getByRole("radio", { name, exact: true }).click();
      await b.getByRole("button", { name: "Use this style" }).click();
      await sleep(300);
    };
    const versionAfter = (n) => until(async () => {
      const x = await mine();
      return x.versions.length > n && !(await jobsRunning()) && x;
    }, { timeout: 3 * 60_000, every: 700, what: `v${n + 1} of the frame demo` });

    // Before v1: four cards, Polished's frame (Browser) checked; a Laptop pick shows the sample still.
    await tab("Video");
    await group().scrollIntoViewIfNeeded();
    const names = (await group().getByRole("radio").allInnerTexts()).map((t) => t.trim());
    check("before v1: the Video tab's Frame section has None, Browser, App window, Laptop, Browser (Polished's) checked, no sample yet",
      names.join() === "None,Browser,App window,Laptop" && (await checked()) === "Browser" && /Your video will play here\./.test(await previewText()), `${names.join()} | ${await checked()}`);
    await shot("40-frame-section");
    await card("Laptop").click();
    check("picking Laptop shows the sample still in the preview", (await previewText()).includes(sampleOf("Laptop")) && (await pillText("Frame")) === "Frame Laptop", await previewText());
    await shot("41-frame-sample-laptop");

    // 9:16: the Laptop is off and the frame falls back to Polished's; a click on it does nothing.
    await format("9:16");
    const laptop = card("Laptop");
    check("in 9:16 the Laptop is off (Not in 9:16, the note says why), the frame falls back to Browser, the Frame pill is yellow",
      (await laptop.getAttribute("aria-disabled")) === "true" && /Not in 9:16/.test(await laptop.innerText()) && (await tools().innerText()).includes("Laptop needs a wide video, so it is off in 9:16.") && (await checked()) === "Browser"
        && (await pillText("Frame")) === "Frame Browser" && (await yellow("Frame")) && (await previewText()).includes(sampleOf("Browser")), `${await checked()} | ${await pillText("Frame")}`);
    await laptop.click({ force: true }); // aria-disabled: not actionable for Playwright
    check("in 9:16 a click on the Laptop does nothing", (await checked()) === "Browser" && (await mine()).options.frame === "browser");
    await shot("42-frame-9x16");

    // An own-camera style: no Frame section, and the sample goes even after a pick.
    await card("App window").click();
    await browse("Launch video");
    check("an own-camera style (Launch): no Frame section, its camera note", (await group().count()) === 0 && (await tools().innerText()).includes("A launch video moves its own camera."));
    check("after a Frame pick, an own-camera style shows no sample still", !(await previewText()).includes("Sample ·") && /Your video will play here\./.test(await previewText()), await previewText());
    await shot("43-frame-own-camera");

    // Back to Polished (the frame resets to Browser) and 16:9; v1.
    await browse("Polished walkthrough");
    check("back on Polished: the Frame section, Browser checked", (await group().count()) === 1 && (await checked()) === "Browser" && (await mine()).style === "polished");
    await format("16:9");
    let n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    await until(async () => /Making v1/.test(await previewText()), { timeout: 10_000, what: "Making v1" });
    check("while making v1: the preview says Making v1…, no sample", !(await previewText()).includes("Sample ·"));
    let d = await versionAfter(0);
    const v1 = readFileSync(latest(d).html, "utf8");
    check("v1: one run, the page in Browser (data-frame on #window)", runs().length === n + 1 && runs().at(-1).job.options.frame === "browser" && /<div id="window"[^>]* data-frame="browser"/.test(v1), JSON.stringify(runs().at(-1)?.frame));

    // After v1: a Frame-only Send (App window, no text) runs the agent, which swaps the frame.
    await card("App window").click();
    check("after v1: picking App window turns the Frame pill yellow and the note says the agent re-renders",
      (await pillText("Frame")) === "Frame App window" && (await yellow("Frame")) && (await tools().innerText()).includes("A new frame asks the agent to re-render the video."));
    n = runs().length;
    await sendButton().click();
    await until(async () => (await chat().innerText()).includes("Making v2"), { timeout: 10_000, what: "Making v2" });
    d = await versionAfter(1);
    await sleep(500);
    await shot("44-frame-window-v2");
    const r = runs().at(-1);
    check("a Frame-only Send makes v2 with the agent: an empty prompt, changed frame, options.frame window, swapped from browser",
      runs().length === n + 1 && r.job.prompt === "" && r.job.changed.join() === "frame" && r.job.options.frame === "window" && r.frame?.from === "browser" && r.frame?.to === "window",
      JSON.stringify({ prompt: r?.job?.prompt, changed: r?.job?.changed, frame: r?.frame }));
    const v2 = readFileSync(latest(d).html, "utf8");
    check("v2's index.html has data-frame=\"window\" on #window and the window frame's blocks", /<div id="window"[^>]* data-frame="window"/.test(v2) && v2.includes("/* FRAME:CSS BEGIN (window) */") && v2.includes("<!-- FRAME:HTML BEGIN (window) -->") && (v2.match(/ data-frame="/g) ?? []).length === 1);
    check("v2's page no longer holds the browser blocks (the swap replaces, it doesn't append)", !v2.includes("FRAME:CSS BEGIN (browser)") && !v2.includes("FRAME:HTML BEGIN (browser)"));
    const vs = existsSync(latest(d).video) ? ffprobe(latest(d).video).streams.find((s) => s.codec_type === "video") : {};
    check("v2's mp4 is 1920×1080", vs.width === 1920 && vs.height === 1080, `${latest(d).video} ${vs.width}×${vs.height}`);

    // The project goes back to its one demo (menus counts them).
    await page.evaluate((h) => (location.hash = h), `#/p/${state.projectId}`);
    await sleep(600);
    await page.getByRole("main").getByRole("button", { name: `${d.name} options`, exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await until(async () => !(await db()).demos.some((x) => x.id === id), { what: "the frame demo deleted" });
    await openDemo();
  },

  async userstyle() {
    const d0 = await openDemo();
    if (!d0.versions.length) throw new Error("no version to try a style on: run the v1 phase first");
    const ffmpeg = require("ffmpeg-static");
    // A 4 s test pattern, a 2:10 one (too long), and a text file named .mp4.
    const clip = (name, secs) => (execFileSync(ffmpeg, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `testsrc=duration=${secs}:size=640x360:rate=25`, "-pix_fmt", "yuv420p", join(out, name)]), join(out, name));
    const good = clip("reference-clip.mp4", 4);
    const long = clip("too-long-clip.mp4", 130);
    const junk = join(out, "not-a-video.mp4");
    writeFileSync(junk, "this is not a video");
    // Main reads REPLIX_PICK_VIDEO on each Choose video.
    const pickVideo = (p) => app.evaluate((_, path) => void (process.env.REPLIX_PICK_VIDEO = path), p);
    const projectPage = async () => {
      await page.evaluate((h) => (location.hash = h), `#/p/${d0.projectId}`);
      await sleep(600);
    };
    const newDemo = async () => {
      await projectPage();
      const ids = new Set((await db()).demos.map((x) => x.id));
      await page.getByRole("main").getByRole("button", { name: "New demo", exact: true }).click();
      await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()) && !ids.has(page.url().split("/").pop()), { what: "a new demo" });
      await sleep(500);
      return page.url().split("/").pop();
    };
    const browser = () => page.locator("dialog[open]").filter({ has: page.getByRole("heading", { name: /^(Choose a style|Make a style from a video)$/ }) });
    const rail = (name) => browser().getByRole("button", { name: new RegExp(`^${name}\\s+\\d+$`) });
    const railCount = async (name) => Number((await rail(name).innerText()).match(/(\d+)\s*$/)?.[1]);
    const grid = () => browser().getByRole("radiogroup", { name: "Styles" });
    const makeButton = () => browser().getByRole("button", { name: "Make style", exact: true });
    const field = () => browser().getByRole("form", { name: "Make a style from a video" });
    const styles = () => page.evaluate(() => window.replix.styles.list());
    const mine = async () => (await styles()).filter((s) => !s.removed);
    const toast = () => page.locator("[data-toast]");
    const browse = async () => {
      await chat().getByRole("button", { name: /^Browse all \d+ styles$/ }).click();
      await browser().waitFor();
    };
    const NAME = "Test editorial launch";

    // 1: A1, Yours empty: the add tile only, the lead line; the add tile is last in All.
    const demoId = await newDemo();
    await browse();
    await rail("Yours").click();
    await shot("27-userstyle-yours-empty");
    check("A1: Yours 0 holds only the add tile and the lead line",
      (await railCount("Yours")) === 0 && (await grid().getByRole("radio").count()) === 0 && (await grid().getByRole("button", { name: /^Make a style from a video/ }).count()) === 1
        && (await browser().innerText()).includes("Have a video you want yours to look like? Replix reads it frame by frame and turns its motion into a style for your screens."));
    await rail("All").click();
    // The built-in styles (STYLES): every count below is these plus the ready user styles.
    const builtin = await railCount("All");
    check(`A1: the add tile is last in All, after the ${builtin} built-in styles`, builtin >= 10 && (await grid().getByRole("radio").count()) === builtin
      && (await grid().locator(":scope > button").last().innerText()).includes("Make a style from a video"));

    // 2: A2, A2′: the form; a video that's too long, a file that isn't one, then a good one.
    await grid().getByRole("button", { name: /^Make a style from a video/ }).click();
    await browser().getByRole("heading", { name: "Make a style from a video" }).waitFor();
    const formText = await browser().innerText();
    check("A2′ empty: the drop zone, its hint, What happens and the cost; Make style off",
      /Drop a video, or choose one[\s\S]*Choose video[\s\S]*mp4, mov or webm, up to 2 minutes\./.test(formText) && /What happens[\s\S]*About 30–45 min\. Runs with Claude Code \(Opus 5\.5\)/.test(formText) && (await makeButton().isDisabled()), formText.replace(/\n+/g, " | ").slice(0, 300));
    await pickVideo(long);
    await browser().getByRole("button", { name: "Choose video" }).click();
    await until(async () => (await browser().innerText()).includes("This video is 2:10."), { timeout: 15_000, what: "too long" });
    check("A2′ too long: the file's card and the message; Make style off", (await browser().innerText()).includes("This video is 2:10. Use one up to 2:00, or trim it to the part you like first.") && (await makeButton().isDisabled()));
    await pickVideo(junk);
    await browser().getByRole("button", { name: "Change" }).click();
    await until(async () => (await browser().innerText()).includes("Couldn't read that file as a video."), { timeout: 15_000, what: "unreadable" });
    check("A2′ not a video: Couldn't read that file as a video. Use an mp4, mov or webm.", (await browser().innerText()).includes("Couldn't read that file as a video. Use an mp4, mov or webm.") && (await makeButton().isDisabled()));
    await pickVideo(good);
    await browser().getByRole("button", { name: "Choose video" }).click();
    await until(async () => (await browser().innerText()).includes("reference-clip.mp4"), { timeout: 15_000, what: "the clip read" });
    const card = (await browser().innerText()).replace(/\n+/g, " | ");
    check("A2: the reference's card: name, 0:04 · 640×360 · 25 fps", /reference-clip\.mp4 \| [^|]* · 0:04 · 640×360 · 25 fps/.test(card), card.slice(0, 200));
    check("A2: 1 agent for a 4 s video", card.includes("1 agent reads it, plus look and sound"));
    await browser().getByRole("textbox", { name: "Name", exact: true }).fill(NAME);
    check("A2: Short name follows the name's first word", (await browser().getByRole("textbox", { name: /^Short name/ }).inputValue()) === "Test");
    const tryOn = browser().getByRole("combobox", { name: "Try it on" });
    const v = d0.versions.at(-1);
    check("A2: Try it on lists versions newest first as <Project> › <demo> · v<N>", / › [^\n]+ · v\d+/.test(await tryOn.locator("option").first().innerText()), await tryOn.locator("option").first().innerText());
    // The main demo's latest version: its html is what the style is tried on.
    const opts = await tryOn.locator("option").allInnerTexts();
    const want = opts.findIndex((o) => o.endsWith(` › ${d0.name} · v${v.number}`));
    await tryOn.selectOption(String(want));
    check("A2: Make style is on", await makeButton().isEnabled());
    await shot("28-userstyle-form");

    // 3: Make style with a writer that fails once (A5), Try again, then ready (A4).
    writeFileSync(failOnce, "");
    let n = runs().length;
    await makeButton().click();
    await browser().getByRole("heading", { name: "Choose a style" }).waitFor();
    check("A3: back on the grid, Yours selected, its card selected", (await rail("Yours").getAttribute("aria-current")) === "true"
      && /^Test editorial launch, (making|failed)$/.test((await grid().getByRole("radio", { checked: true }).getAttribute("aria-label")) ?? ""));
    const s0 = await until(async () => (await mine()).find((s) => s.label === NAME), { timeout: 10_000, what: "the style row" });
    const r = await until(async () => runs().length > n && runs().at(-1), { timeout: 15_000, what: "the writer's run" });
    check("the writer runs: /write-video-style <job.json>, pass 1, no prompt, tried on that version", r.prompt.startsWith("/write-video-style ") && r.skill === "write-video-style" && r.job?.pass === 1 && r.job.prompt === "" && r.job.tryOn?.html === v.html && r.job.name === NAME && r.job.short === "Test", r.prompt);
    const failed = await until(async () => (await mine()).find((s) => s.id === s0.id && s.run?.state === "failed"), { timeout: 60_000, what: "the failed pass" });
    await sleep(500);
    await shot("29-userstyle-failed");
    const a5 = await browser().innerText();
    check("A5: the failed step with the error under it; Delete and Try again", a5.includes(failed.run.error) && /Trying it on [^\n]+ v\d+/.test(a5) && (await browser().getByRole("button", { name: "Try again" }).count()) === 1 && (await browser().getByRole("button", { name: "Delete", exact: true }).count()) === 1, failed.run.error);
    n = runs().length;
    await browser().getByRole("button", { name: "Try again" }).click();
    const done = await until(async () => (await mine()).find((s) => s.id === s0.id && s.pass === 1 && !s.run), { timeout: 3 * 60_000, every: 700, what: "the style ready" });
    check("Try again re-runs pass 1, with the same prompt", runs().length === n + 1 && runs().at(-1).job?.pass === 1 && runs().at(-1).job.prompt === "");
    check("the ready row: style.json's fields, its proof", done.purpose === "Launch" && done.length === "20–30 s" && done.ownCamera === true && done.description === "Bold headlines over your screens." && existsSync(done.proof ?? ""), JSON.stringify({ ...done, run: null, tryOn: null }).slice(0, 200));
    await sleep(500);
    const ready = grid().getByRole("radio", { name: NAME, exact: true });
    await shot("30-userstyle-ready");
    check("A4: the card reads Launch · 20–30 s, its picture the video's poster", (await ready.innerText()).includes("Launch · 20–30 s") && /poster\.jpg$/.test(decodeURIComponent((await ready.locator("img").getAttribute("src")) ?? "")));
    check(`A4: Yours 1, All ${builtin + 1}, Search ${builtin + 1} styles`, (await railCount("Yours")) === 1 && (await railCount("All")) === builtin + 1 && (await browser().getByRole("searchbox").getAttribute("placeholder")) === `Search ${builtin + 1} styles`);
    const a4 = await browser().innerText();
    check("A4: the reference and your screens, From the file, What's off?", /Reference[\s\S]*Your screens/.test(a4) && a4.includes("reference-clip.mp4") && (await browser().locator("video").count()) === 2 && (await browser().getByRole("textbox", { name: /^What's off/ }).count()) === 1);
    await browser().getByRole("button", { name: "Play", exact: true }).click();
    await sleep(1200);
    const times = await browser().locator("video").evaluateAll((els) => els.map((el) => el.currentTime));
    check("A4: one Play plays both", times.every((t) => t > 0.3), times.join());
    await browser().getByRole("button", { name: "Pause", exact: true }).click();

    // 4: Use this style, then a v1 made with it (the generated skill).
    await browser().getByRole("button", { name: "Use this style" }).click();
    check("Use this style sets it: Style: Test", (await styleButton().getAttribute("aria-label")) === "Style: Test" && (await db()).demos.find((x) => x.id === demoId)?.style === s0.id);
    await styleButton().click();
    check(`the Style menu lists it (Browse all ${builtin + 1} styles…)`, (await page.getByRole("menuitemradio", { name: new RegExp(`^${NAME}`) }).count()) === 1 && (await page.getByRole("menuitem", { name: new RegExp(`^Browse all ${builtin + 1} styles…`) }).count()) === 1);
    await page.keyboard.press("Escape");
    n = runs().length;
    await composer().fill(PROMPT1);
    await sendButton().click();
    const mv = await until(async () => runs().length > n && runs().at(-1), { timeout: 15_000, what: "the make run" });
    check("a v1 with it runs its skill: /create-custom-demo-video, job.style its id", mv.prompt.startsWith("/create-custom-demo-video ") && mv.skill === "create-custom-demo-video" && mv.job?.style === s0.id, mv.prompt);
    const made = await until(async () => {
      const x = (await db()).demos.find((y) => y.id === demoId);
      return x && !(await jobsRunning()) && x.chat.at(-1)?.role !== "run" && x;
    }, { timeout: 3 * 60_000, every: 700, what: "v1 with the style" });
    await sleep(500);
    check("v1 is made with it, the Test tag", made.versions.length === 1 && /\sTest$/.test((await chat().locator("p").filter({ hasText: /^v1 · / }).innerText()).trim()), made.chat.at(-1)?.text ?? "");
    await pill("Format").click();
    await sleep(500);
    check("its Video tab: This style moves its own camera., no Auto zoom switch, no Frame section (a user style draws no frame)", (await tools().getByRole("switch", { name: "Auto zoom" }).count()) === 0 && (await tools().innerText()).includes("This style moves its own camera.")
      && (await tools().getByRole("radiogroup", { name: "Frame", exact: true }).count()) === 0 && (await pillText("Frame")) === "Frame None");

    // 5: from another draft: Rename, then a refine that hangs: the sticky toast while closed, Show, Stop, Try again.
    const otherId = await newDemo();
    await browse();
    await rail("Yours").click();
    await grid().getByRole("radio", { name: NAME, exact: true }).click();
    await browser().getByRole("button", { name: `${NAME} options` }).click();
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    const rename = page.getByRole("dialog", { name: "Rename style" });
    await rename.getByRole("textbox", { name: "Name", exact: true }).fill("Renamed launch");
    await rename.getByRole("textbox", { name: "Short name" }).fill("Renamed");
    await rename.getByRole("button", { name: "Save" }).click();
    const RENAMED = "Renamed launch";
    check("Rename saves the name and the short name", await until(async () => (await mine()).find((s) => s.id === s0.id && s.label === RENAMED && s.short === "Renamed"), { timeout: 5000 }).then(() => true, () => false)
      && (await grid().getByRole("radio", { name: RENAMED, exact: true }).count()) === 1);
    writeFileSync(hangOnce, "");
    n = runs().length;
    const prompt = "Headlines build slower than the reference.";
    // Diagnostics for a CI-only failure: what is open and focused around the refine's Enter.
    const where = (at) => page.evaluate((at) => {
      const a = document.activeElement;
      const off = [...document.querySelectorAll("input")].find((i) => /^What's off/.test(i.getAttribute("aria-label") ?? ""));
      const open = [...document.querySelectorAll("dialog[open]")].map((d) => d.querySelector("h1,h2")?.textContent ?? "?");
      return `${at}: dialogs [${open.join(", ")}], focus ${a?.tagName} "${a?.getAttribute("aria-label") ?? a?.textContent?.slice(0, 40) ?? ""}", What's off = "${off?.value ?? "(none)"}"`;
    }, at).then((t) => console.log(`  ${t}`), () => {});
    await where("before fill");
    await browser().getByRole("textbox", { name: /^What's off/ }).fill(prompt);
    await where("after fill");
    await browser().getByRole("textbox", { name: /^What's off/ }).press("Enter");
    await where("after Enter");
    // On a timeout, say what the dialog shows instead (a refusal is a Problem under the field).
    await until(async () => (await browser().innerText()).includes("Reading the video"), { timeout: 15_000, what: "the refine's steps" }).catch(async (e) => {
      // Its own line: check() cuts a failure's detail to 200 characters.
      const shows = (await browser().innerText().catch(() => "(none open)")).replace(/\n+/g, " | ");
      console.log(`  the refine's steps didn't show; window ${await page.evaluate(() => `${innerWidth}×${innerHeight}`)}; the dialog: ${shows}`);
      throw e;
    });
    await sleep(400);
    await shot("31-userstyle-making");
    const a3 = await browser().innerText();
    check("A3: the making card, From the file, the steps, Stop", /Making · about 15 min left/.test(a3) && a3.includes("From reference-clip.mp4, 0:04.") && /Cut into 100 frames[\s\S]*Reading the video[\s\S]*Building the engine/.test(a3) && (await browser().getByRole("button", { name: "Stop", exact: true }).count()) === 1, a3.replace(/\n+/g, " | ").slice(0, 300));
    const rr = runs().at(-1);
    check("the refine is pass 2 with the prompt, from pass 1", runs().length === n + 1 && rr.job?.pass === 2 && rr.job.prompt === prompt && /pass1$/.test(rr.job.previous ?? ""));
    await browser().getByRole("button", { name: "Close", exact: true }).first().click();
    const sticky = await until(async () => /Making “Renamed launch” · about 15 min/.test(await toast().innerText()) && toast().innerText(), { timeout: 5000, what: "the sticky toast" }).catch(() => "");
    await shot("32-userstyle-toast");
    check("closed while it runs: the sticky toast with Show", !!sticky && (await toast().getByRole("button", { name: "Show" }).count()) === 1, sticky);
    await sleep(5500);
    check("the sticky toast stays", /Making “Renamed launch”/.test(await toast().innerText()));
    await toast().getByRole("button", { name: "Show" }).click();
    await browser().waitFor();
    check("Show opens the browser on Yours with the style selected",
      (await rail("Yours").getAttribute("aria-current")) === "true" && /^Renamed launch, making$/.test((await grid().getByRole("radio", { checked: true }).getAttribute("aria-label")) ?? ""));
    // After its exit animation.
    check("the toast goes while the browser is open", await until(async () => !/Making/.test(await toast().innerText()), { timeout: 3000 }).then(() => true, () => false));
    await browser().getByRole("button", { name: "Stop", exact: true }).click();
    await until(async () => (await mine()).find((s) => s.id === s0.id && s.run?.state === "stopped"), { timeout: 30_000, what: "stopped" });
    await sleep(400);
    check("A5 stopped: Stopped. under the step, Try again", (await browser().innerText()).includes("Stopped.") && (await browser().getByRole("button", { name: "Try again" }).count()) === 1);
    n = runs().length;
    await browser().getByRole("button", { name: "Try again" }).click();
    const refined = await until(async () => (await mine()).find((s) => s.id === s0.id && s.pass === 2 && !s.run), { timeout: 3 * 60_000, every: 700, what: "pass 2" });
    check("Try again re-runs pass 2 with the same prompt; only pass 2 is kept", runs().at(-1).job?.pass === 2 && runs().at(-1).job.prompt === prompt
      && readdirSync(join(userData, "styles", s0.id)).filter((f) => /^pass\d+$/.test(f)).join() === "pass2" && !!refined.proof);

    // 6: Delete style: the dialog, then the demo made with it shows Deleted style.
    await browser().getByRole("button", { name: `${RENAMED} options` }).click();
    await page.getByRole("menuitem", { name: "Delete style" }).click();
    const del = page.getByRole("dialog", { name: `Delete ${RENAMED}?` });
    check("Delete style asks: Demos that use it keep their videos.", (await del.innerText()).includes("Demos that use it keep their videos."));
    await del.getByRole("button", { name: "Delete" }).click();
    await until(async () => !(await mine()).length, { timeout: 10_000, what: "the style deleted" });
    await sleep(400);
    check(`deleted: Yours 0, All ${builtin}`, (await railCount("Yours")) === 0 && (await railCount("All")) === builtin);
    check("its row stays (removed) while a demo uses it", (await styles()).some((s) => s.id === s0.id && s.removed));
    await browser().getByRole("button", { name: "Close", exact: true }).first().click();
    await projectPage();
    const demoCard = () => page.locator(`a[href="#/p/${d0.projectId}/d/${demoId}"]`);
    check("the demo made with it reads Deleted style", /\bv1\s+Deleted style\b/.test(await demoCard().innerText()), (await demoCard().innerText()).replace(/\n+/g, " | "));

    // The project goes back to its one demo; the style's row and folder go at the next GC.
    for (const id of [demoId, otherId]) {
      const name = (await db()).demos.find((x) => x.id === id).name;
      await page.getByRole("main").getByRole("button", { name: `${name} options`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await until(async () => !(await db()).demos.some((x) => x.id === id), { what: `${name} deleted` });
    }
    await pickVideo("");
    await openDemo();
  },

  async narrow() {
    await openDemo();
    await page.setViewportSize({ width: 900, height: 800 });
    await sleep(500);
    const show = page.getByRole("radiogroup", { name: "Show" });
    check("under 1000px: Chat / Preview / Tools control", await show.isVisible());
    await show.getByRole("radio", { name: "Tools" }).click();
    await sleep(300);
    await shot("14-narrow-tools");
    check("under 1000px: Tools pane alone", (await tools().isVisible()) && !(await chat().isVisible()));
    await show.getByRole("radio", { name: "Chat" }).click();
    await pill("Format").click();
    await sleep(300);
    check("clicking a pill shows its tab in the Tools pane", (await tools().isVisible()) && (await tools().getByRole("tab", { name: "Video" }).getAttribute("aria-selected")) === "true");
    await page.setViewportSize({ width: 1440, height: 900 });
    await sleep(300);
  },

  async download() {
    const d = await openDemo();
    const v = latest(d);
    const dialog = () => page.getByRole("dialog", { name: `Export v${v.number}` });
    const radio = (name) => dialog().getByRole("radiogroup", { name: "Resolution" }).getByRole("radio", { name, exact: true });
    const exportButton = () => preview().getByRole("button", { name: "Export…" });
    const hd = (f) => f.endsWith(`-v${v.number}.mp4`);
    /** Save… on the open dialog, and its HD mp4 in saves/ (an earlier one is removed first). */
    const saveHd = async () => {
      for (const f of readdirSync(saves).filter(hd)) rmSync(join(saves, f));
      await dialog().getByRole("button", { name: "Save…" }).click();
      return until(async () => readdirSync(saves).find(hd), { timeout: 15_000, what: "saved mp4" }).catch(() => null);
    };
    // 1: HD, checked every time the dialog opens, saves the mp4.
    await exportButton().click();
    check("Export… opens Export v<N> with HD checked", (await dialog().isVisible()) && (await radio("HD").getAttribute("aria-checked")) === "true");
    await shot("14b-export-dialog");
    // The account phase may have verified an email already: then Save… never shows the verify dialog.
    const verified = verifyOn && (await page.evaluate(() => window.replix.verify.status()));
    if (verified) log(`already verified (${verified}): no verify dialog`);
    else if (verifyOn) {
      const verify = () => page.getByRole("dialog");
      const saved = saveHd();
      await verify().getByRole("heading", { name: "Verify your email to download" }).waitFor({ timeout: 5000 });
      check("Export… › HD, not verified: the Verify your email dialog", true);
      await shot("35-verify-email");
      await verify().getByLabel("Email").fill("e2e@replix.test");
      await verify().getByRole("button", { name: "Send link" }).click();
      await verify().getByRole("heading", { name: "Check your inbox" }).waitFor({ timeout: 10_000 });
      check("Send link: Check your inbox", true);
      await shot("36-verify-inbox");
      const file = await saved;
      check("the link clicked: the dialog closes and the mp4 saves", !!file && (await verify().count()) === 0, file);
      await exportButton().click();
    }
    const file = await saveHd();
    check("Export… › HD saves the latest version's mp4 with no verify dialog", !!file && (await page.getByRole("dialog").count()) === 0, file);
    // 2: 4K, followed as a card in the chat; Send stays on meanwhile.
    await exportButton().click();
    await radio("4K").click();
    await dialog().getByRole("button", { name: "Save…" }).click();
    check("Export… › 4K: the chat shows Exporting v<N> in 4K", await until(async () => (await chat().innerText()).includes(`Exporting v${v.number} in 4K`), { timeout: 10_000, what: "export card" }).catch(() => false));
    await shot("14c-exporting-4k");
    await composer().fill("x");
    check("while exporting: Send is on", await sendButton().isEnabled());
    await composer().fill("");
    const saved = await until(async () => (await chat().innerText()).includes(`v${v.number} in 4K is saved.`), { timeout: 5 * 60_000, every: 1000, what: "4K saved" }).catch(() => false);
    check("the export card reads saved", saved);
    const k = readdirSync(saves).find((f) => f.endsWith(`-v${v.number}-4k.mp4`));
    const vs = k ? ffprobe(join(saves, k)).streams.find((s) => s.codec_type === "video") : {};
    const [w, h] = { "16:9": [3840, 2160], "9:16": [2160, 3840], "1:1": [2160, 2160] }[v.options.format];
    check("Export… › 4K saves the version at twice its size", vs.width === w && vs.height === h, `${k} ${vs.width}×${vs.height}`);
    check("the 4K render is kept in v<N>/4k/ for the next one", existsSync(join(dirname(v.html), "4k", "video.mp4")));
    // 3: made once, it's Ready; Cancel closes.
    await exportButton().click();
    check("Export… again: the 4K radio shows Ready", await until(async () => /Ready/.test(await radio("4K").innerText()), { timeout: 5000, what: "Ready" }).catch(() => false), await radio("4K").innerText());
    await shot("14d-export-ready");
    await dialog().getByRole("button", { name: "Cancel" }).click();
    check("Cancel closes the dialog", await until(async () => (await dialog().count()) === 0, { timeout: 5000, what: "dialog closed" }).catch(() => false));
  },

  // Settings › Account: the verify dialog with Settings wording (Verify email, Change email); nothing downloads.
  async account() {
    const sidebar = () => page.getByRole("navigation", { name: "Sidebar" });
    const main = () => page.getByRole("main");
    const dialog = () => page.getByRole("dialog");
    const status = () => page.evaluate(() => window.replix.verify.status());
    const text = async (l) => (await l.innerText()).replace(/\s+/g, " ");
    const closed = () => dialog().waitFor({ state: "hidden", timeout: 15_000 }).then(() => true, () => false);
    const savesLine = "The video saves when you do.";
    await page.evaluate(() => (location.hash = "#/"));
    await sleep(500);
    const link = sidebar().getByRole("link", { name: "Account", exact: true });
    if (!verifyOn) return void check("VERIFY_EMAIL_TO_DOWNLOAD off: no Account link in the sidebar", (await link.count()) === 0 && (await sidebar().getByRole("link", { name: "Agents" }).isVisible()));
    await link.click();
    await main().getByRole("heading", { name: "Account", exact: true }).waitFor({ timeout: 5000 });
    check("the sidebar's Account link: the Account page", true);
    if (!(await status())) {
      await main().getByText("No email yet").waitFor({ timeout: 5000 });
      check("not verified: No email yet", true);
      await shot("37-account-unverified");
      const mp4s = readdirSync(saves).filter((f) => f.endsWith(".mp4")).length;
      await main().getByRole("button", { name: "Verify email" }).click();
      await dialog().getByRole("heading", { name: "Verify your email", exact: true }).waitFor({ timeout: 5000 });
      check("Verify email: the Verify your email dialog, without Download's line", (await dialog().getByText(savesLine).count()) === 0);
      await dialog().getByLabel("Email").fill("settings@replix.test");
      await dialog().getByRole("button", { name: "Send link" }).click();
      await dialog().getByRole("heading", { name: "Check your inbox" }).waitFor({ timeout: 10_000 });
      check("Send link: Check your inbox, without Download's line", (await dialog().getByText(savesLine).count()) === 0);
      const shut = await closed();
      await sleep(1000); // a Download would have saved by now
      check("the link clicked: the dialog closes, the card shows the email and Change email, nothing saves",
        shut && (await main().getByText("settings@replix.test").isVisible()) && (await main().getByRole("button", { name: "Change email" }).isVisible()) && readdirSync(saves).filter((f) => f.endsWith(".mp4")).length === mp4s,
        await text(main()));
    }
    const current = await status();
    await shot("38-account-verified");
    await main().getByRole("button", { name: "Change email" }).click();
    await dialog().getByRole("heading", { name: "Change your email" }).waitFor({ timeout: 5000 });
    check("Change email: the Change your email dialog, empty, names the current email",
      (await dialog().innerText()).includes(current) && (await dialog().getByLabel("Email").inputValue()) === "", await text(dialog()));
    await shot("39-account-change");
    await dialog().getByLabel("Email").fill("new@replix.test");
    await dialog().getByRole("button", { name: "Send link" }).click();
    check("the new email verified: the card shows it", (await closed()) && (await main().getByText("new@replix.test").isVisible()), await text(main()));
    const posts = linkPosts;
    await main().getByRole("button", { name: "Change email" }).click();
    await dialog().getByLabel("Email").fill("new@replix.test");
    await dialog().getByRole("button", { name: "Send link" }).click();
    check("Change email to the current one: the dialog closes, nothing is sent", (await closed()) && linkPosts === posts, `${linkPosts - posts} sent`);
  },

  async menus() {
    const d = await openDemo();
    await page.evaluate((h) => (location.hash = h), `#/p/${d.projectId}`);
    await sleep(600);
    const card = () => page.getByRole("main").getByRole("listitem").filter({ hasText: d.name });
    await card().getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await until(async () => (await db()).demos.filter((x) => x.projectId === d.projectId).length === 2, { what: "duplicated demo" });
    check("demo menu: Duplicate", true);
    const copy = (await db()).demos.find((x) => x.projectId === d.projectId && x.id !== d.id);
    await page.getByRole("main").getByRole("listitem").filter({ hasText: copy.name }).getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await page.getByLabel("Demo name").fill("Second demo");
    await page.getByRole("button", { name: "Save" }).click();
    check("demo menu: Rename", await until(async () => (await db()).demos.some((x) => x.name === "Second demo")));
    await page.getByRole("main").getByRole("listitem").filter({ hasText: "Second demo" }).getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    check("demo menu: Delete", await until(async () => !(await db()).demos.some((x) => x.name === "Second demo")));
    check("Delete keeps the files the original still plays", existsSync(latest(d).video));
    await page.evaluate(() => (location.hash = "#/"));
    await sleep(500);
    await shot("15-projects");
    const p = (await db()).projects.find((x) => x.id === d.projectId);
    const projectCard = () => page.getByRole("main").getByRole("listitem").filter({ hasText: p.name });
    await projectCard().getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    check("project menu: Duplicate", await until(async () => (await db()).projects.length === 2));
    await page.getByRole("main").getByRole("listitem").filter({ hasText: `${p.name} (copy)` }).getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    check("project menu: Archive", await until(async () => (await db()).projects.some((x) => x.archived)));
    const copyId = (await db()).projects.find((x) => x.archived).id;
    await page.evaluate(() => (location.hash = "#/?view=archived"));
    await sleep(500);
    await page.getByRole("main").getByRole("listitem").first().getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    check("project menu: Delete", await until(async () => !(await db()).projects.some((x) => x.id === copyId)));
    check("Delete removes the project's folder, keeps the original's files", !existsSync(join(userData, "projects", copyId)) && existsSync(latest(d).video));
    await page.evaluate(() => (location.hash = "#/"));
    await projectCard().getByRole("button", { name: /options$/ }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await page.getByLabel("Project name").fill("Taskly");
    await page.getByRole("button", { name: "Save" }).click();
    check("project menu: Rename", await until(async () => (await db()).projects.some((x) => x.name === "Taskly")));
  },

  async restart() {
    const before = await openDemo();
    await close();
    await launch();
    await sleep(1000);
    const d = await openDemo();
    await sleep(800);
    await shot("16-after-restart");
    check("versions and chat survive a restart", d.versions.length === before.versions.length && d.chat.length === before.chat.length);
    check("toolbar reads the latest version after a restart", new RegExp(`\\bv${latest(d).number}\\b`).test(await toolbarTag()));
    check("no interrupted run after a clean restart", !d.chat.some((m) => m.role === "error" && /interrupted/.test(m.text)));
    // The track the music phase removed: a launch deletes it (row and file) once no demo picks it.
    const t = state.removedTrack;
    if (t) {
      const picked = (await db()).demos.some((x) => x.options.music === t.id);
      const listed = (await page.evaluate(() => window.replix.music.list())).some((x) => x.id === t.id);
      check(`launch: a removed track ${picked ? "a demo still picks stays" : "no demo picks is gone, row and file"}`, picked ? listed && existsSync(t.file) : !listed && !existsSync(t.file));
    }
  },

  async codex() {
    const missing = join(out, "no-such-cli"); // REPLIX_<…>_BIN pointing here: that agent isn't installed
    const menu = () => page.getByRole("dialog", { name: /^Model: / }); // the agent switch and the models' menu
    const agentRadio = (name) => menu().getByRole("radiogroup", { name: "Agent" }).getByRole("radio", { name, exact: true });
    const rows = () => menu().getByRole("menuitemradio");
    const mainText = async () => (await page.locator("main").innerText()).replace(/\s+/g, " ");
    /** Settings › Check again; resolves when `want` shows on the page (Settings or its toast). */
    const checkAgain = async (want) => {
      await page.evaluate(() => (location.hash = "#/settings"));
      await page.getByRole("button", { name: "Check again" }).click();
      return until(async () => want.test(await page.locator("body").innerText()), { timeout: 15_000, what: String(want) }).catch(() => false);
    };
    /** A fresh profile up to the end of setup; returns the setup card's text once a CLI was found. */
    const freshSetup = async (extra, name) => {
      const dir = join(dirname(userData), name);
      rmSync(dir, { recursive: true, force: true });
      await close();
      await launch(extra, dir);
      if (page.url().includes("#/welcome")) await page.getByRole("button", { name: "Get started" }).click();
      return until(async () => {
        const t = await mainText();
        return /\d+\.\d+\.\d+/.test(t) && t;
      }, { timeout: 30_000, what: "an agent found" });
    };

    // 1: both found (Check again: one toast names both); Settings › Agents lists them.
    check("Check again with both: Claude Code 2.1.296 and Codex 0.162.1 are ready", await checkAgain(/Claude Code 2\.1\.296 and Codex 0\.162\.1 are ready/));
    await shot("27-settings-agents");
    check("Settings › Agents: a row per agent, found", /Agents Status .* Claude Code 2\.1\.296 .* Codex 0\.162\.1 .*Check again/.test(await mainText()), await mainText());
    check("the sidebar's Settings link reads Agents", await page.getByRole("navigation", { name: "Sidebar" }).getByRole("link", { name: "Agents" }).isVisible());

    // 2: the menu opens on the current model's agent; the switch changes only the list.
    const d0 = await openDemo();
    await modelButton().click();
    check("model menu opens on Claude Code: its 4 models and its footer",
      (await agentRadio("Claude Code").getAttribute("aria-checked")) === "true" && (await rows().count()) === 4 && /Runs in your Claude Code\. Settings-only changes don.t use it\./.test(await menu().innerText()));
    await shot("28-model-menu-claude");
    await agentRadio("Codex").click();
    const names = await rows().allInnerTexts();
    check("flipping to Codex keeps the menu open and lists the models its Codex lists (debug models: by priority, hidden left out; GPT-6-Astra Recommended, not the first) with its footer",
      (await menu().isVisible()) && names.length === 2 && /^GPT-6\.1-Sol\s+Latest workhorse[\s\S]*GPT-6-Astra\s+Recommended\s+Frontier intelligence/.test(names.join("\n")) && /Runs in your Codex\./.test(await menu().innerText()), names.join(" | ").replace(/\n/g, " "));
    check("flipping doesn't change the demo's model", (await modelButton().getAttribute("aria-label")) === "Model: Opus 5.5");
    await shot("29-model-menu-codex");
    await agentRadio("Codex").focus();
    await page.keyboard.press("ArrowLeft");
    const flipped = (await agentRadio("Claude Code").getAttribute("aria-checked")) === "true" && (await rows().count()) === 4;
    await page.keyboard.press("ArrowDown");
    check("keyboard: Left flips the switch, Down moves on to a model row", flipped && (await menu().isVisible()) && (await page.evaluate(() => document.activeElement?.getAttribute("role"))) === "menuitemradio");
    await agentRadio("Codex").click();
    await rows().filter({ hasText: "GPT-6.1-Sol" }).click();
    check("picking GPT-6.1-Sol closes the menu; the trigger reads GPT-6.1-Sol",
      !(await menu().isVisible()) && (await modelButton().innerText()).trim() === "GPT-6.1-Sol" && (await modelButton().getAttribute("aria-label")) === "Model: GPT-6.1-Sol");

    // 3: Send runs Codex, sandboxed, with the skill as a linked mention.
    let n = runs().length;
    let d = await sendAndWait("Show the task list, made by Codex.");
    let r = runs().at(-1);
    const a = r?.argv ?? [];
    const after = (f) => a[a.indexOf(f) + 1];
    const v = latest(d);
    const vdir = versionDir(d, v.number);
    check("Send with GPT-6.1-Sol runs Codex with -m gpt-6.1-sol and the demo's effort",
      runs().length === n + 1 && r.agent === "codex" && after("-m") === "gpt-6.1-sol" && r.effort === d.effort && a.includes(`model_reasoning_effort="${d.effort}"`), JSON.stringify(a));
    check("Codex: exec --json, workspace-write in v<N>/work, user config/rules/hooks, apps, plugins, browser/computer use and bundled/user skills off; the repo never in argv",
      a[0] === "exec" && a.includes("--json") && after("-s") === "workspace-write" && after("-C") === join(vdir, "work")
        && ["--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check", "skills.bundled.enabled=false"].every((f) => a.includes(f))
        && ["hooks", "apps", "plugins", "remote_plugin", "browser_use", "browser_use_external", "computer_use", "tool_suggest", "skill_mcp_dependency_install"].every((f) => a.some((x, i) => x === f && a[i - 1] === "--disable"))
        && a.some((x) => x.startsWith("skills.config=["))
        && !a.includes("--add-dir") && !a.some((x) => /danger|bypass/.test(x)) && !a.some((x) => x.includes(target)), JSON.stringify(a));
    check("Codex: config.toml's sign-in and provider keys carried, nothing else of it; no project AGENTS.md; temp dirs not writable; the user's skill off by path",
      a.includes('cli_auth_credentials_store="keyring" # sign-in') && a.includes('model_providers.corp.base_url="https://llm.example.com/v1"') && !a.some((x) => /^(model=|mcp_servers)/.test(x))
        && ["project_doc_max_bytes=0", "sandbox_workspace_write.exclude_slash_tmp=true", "sandbox_workspace_write.exclude_tmpdir_env_var=true"].every((f) => a.includes(f))
        && a.some((x) => x.startsWith("skills.config=[") && x.includes(JSON.stringify(join(codexHome, "skills", "mine", "SKILL.md")))), JSON.stringify(a));
    check("Codex gets [$<skill>](<v<N>/work>/.agents/skills/<skill>/SKILL.md) <job.json>",
      r.skill === "create-product-demo-video" && r.skillPath === join(vdir, "work", ".agents", "skills", "create-product-demo-video", "SKILL.md") && !!r.job, r.prompt);
    check("a Codex job.json: out, reply and progress in work/; timeline and frames through Replix (check.mjs); image into work/assets",
      Object.keys(r.job?.tools ?? {}).join() === "progress,timeline,frames,image" && ["out", "reply", "progress"].every((k) => dirname(r.job[k]) === join(vdir, "work"))
        && /check\.mjs'? .* timeline$/.test(r.job.tools.timeline) && /check\.mjs'? .* frames$/.test(r.job.tools.frames)
        && r.job.tools.image.replace(/'/g, "").endsWith(` ${join(vdir, "work", "assets")}`), JSON.stringify(r.job?.tools));
    check("the Codex version's logo was copied out of work/assets", pageAssets(v.html).length === 1 && pageAssets(v.html)[0][1], JSON.stringify(pageAssets(v.html)));
    check("the Codex version is made, logged to codex.log", v.number === latest(d0).number + 1 && existsSync(v.video) && existsSync(join(vdir, "codex.log")) && !existsSync(join(vdir, "claude.log")));
    // The fake fails its run if a check fails or its frames call with extra arguments isn't refused.
    check("Codex's checks ran in Replix (stills in v<N>/stills, a bad request refused); work/ and checks/ are gone",
      existsSync(join(vdir, "stills")) && readdirSync(join(vdir, "stills")).filter((f) => f.endsWith(".png")).length === 2 && !existsSync(join(vdir, "work")) && !existsSync(join(vdir, "checks")),
      existsSync(vdir) ? readdirSync(vdir).join() : "no version folder");
    check("the model is stored per demo and remembered", d.model === "gpt-6.1-sol" && (await db()).settings.model === "gpt-6.1-sol");

    // 4: back to a Claude model: the next version runs Claude Code.
    await modelButton().click();
    check("the menu now opens on Codex, GPT-6.1-Sol checked", (await agentRadio("Codex").getAttribute("aria-checked")) === "true" && (await rows().filter({ hasText: "GPT-6.1-Sol" }).getAttribute("aria-checked")) === "true");
    await agentRadio("Claude Code").click();
    await rows().filter({ hasText: "Opus 5.5" }).click();
    // What a run could leave for the next one: a subagent and settings in .claude.
    const dotClaude = join(userData, "projects", d.projectId, ".claude");
    mkdirSync(join(dotClaude, "agents"), { recursive: true });
    writeFileSync(join(dotClaude, "agents", "planted.md"), "---\nname: planted\n---\n");
    writeFileSync(join(dotClaude, "settings.json"), "{}");
    n = runs().length;
    d = await sendAndWait("Back to Claude Code for this one.");
    r = runs().at(-1);
    check("a job start clears .claude but its skills; Claude Code runs with CLAUDE.md loading off",
      !existsSync(join(dotClaude, "agents")) && !existsSync(join(dotClaude, "settings.json")) && existsSync(join(dotClaude, "skills", "create-product-demo-video", "SKILL.md")) && r?.claudeMds === false);
    check("switching back to Opus 5.5 runs Claude Code for the next version", runs().length === n + 1 && r.agent === "claude" && r.model === "claude-opus-5-5" && latest(d).number === v.number + 1, `${r?.agent} ${r?.model}`);
    const allowed = r.argv[r.argv.indexOf("--allowedTools") + 1] ?? "";
    check("a Claude job.json's tools: progress, timeline, frames and image (into v<N>/assets, allowed only as its whole prefix)",
      Object.keys(r.job?.tools ?? {}).join() === "progress,timeline,frames,image" && r.job.tools.image.replace(/'/g, "").endsWith(` ${join(dirname(r.job.out), "assets")}`)
        && allowed.split(",").includes(`Bash(${r.job.tools.image} *)`), JSON.stringify({ tools: r.job?.tools, allowed }));

    // 5: Codex not installed (found missing by Check again): Settings says so, the menu's Codex side is the panel.
    await close();
    await launch({ REPLIX_CODEX_BIN: missing });
    check("Check again with Codex gone: Claude Code 2.1.296 is ready", await checkAgain(/Claude Code 2\.1\.296 is ready/));
    check("Settings: Codex isn't installed, how to install it",
      /Claude Code 2\.1\.296 .* Codex isn.t installed Install it, run codex once to sign in, then check again\. npm install -g @openai\/codex/.test(await mainText()), await mainText());
    await shot("30-settings-codex-missing");
    await openDemo();
    await modelButton().click();
    await agentRadio("Codex").click();
    const panel = (await menu().innerText()).replace(/\s+/g, " ");
    check("Codex not installed: no rows, the panel and Open Settings, no footer",
      (await rows().count()) === 0 && /Codex isn.t installed Install it, run codex once to sign in, then check again in Settings\. Open Settings/.test(panel) && !/Runs in your/.test(panel), panel);
    await shot("31-codex-not-installed");
    await menu().getByRole("button", { name: "Open Settings" }).click();
    check("Open Settings goes to Settings", await until(async () => page.url().endsWith("#/settings"), { timeout: 5000 }).catch(() => false), page.url());

    // 6: setup with only Codex: Continue, and new demos start on its recommended model, GPT-6-Astra (not its first); Settings shows both rows.
    const solo = await freshSetup({ REPLIX_CLAUDE_BIN: missing }, "userdata-codex-only");
    check("setup with only Codex: Claude Code is optional, Codex found, Continue is on",
      /Connect an agent .* Claude Code isn.t installed Optional You can add it later in Settings\. Codex 0\.162\.1/.test(solo) && (await page.getByRole("button", { name: "Continue" }).isEnabled()), solo);
    await shot("32-setup-codex-only");
    await page.getByRole("button", { name: "Continue" }).click();
    await until(async () => page.url().endsWith("#/"), { what: "projects home" });
    await page.evaluate(() => (location.hash = "#/new"));
    await page.getByRole("button", { name: "Choose folder" }).click();
    await until(async () => (await page.locator("main").innerText()).includes(target.split("/").pop()), { what: "folder picked" });
    await page.getByRole("main").getByRole("button", { name: /Start|Create/ }).last().click();
    await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()), { what: "workspace" });
    check("with only Codex, a new demo starts on GPT-6-Astra", (await modelButton().getAttribute("aria-label")) === "Model: GPT-6-Astra");
    await page.evaluate(() => (location.hash = "#/settings"));
    await sleep(500);
    check("Settings with only Codex: Claude Code's row with its install command, Codex found",
      /Claude Code isn.t installed Install it, run claude once .* npm install -g @anthropic-ai\/claude-code Codex 0\.162\.1/.test(await mainText()), await mainText());
    await shot("33-settings-codex-only");

    // 7: setup with only Claude Code (the demo's "one found"), then back to the main profile.
    const claudeOnly = await freshSetup({ REPLIX_CODEX_BIN: missing }, "userdata-claude-only");
    check("setup with only Claude Code: Claude Code found, Codex optional",
      /Claude Code 2\.1\.296 .* Codex isn.t installed Optional You can add it later in Settings\./.test(claudeOnly), claudeOnly);
    await shot("34-setup-claude-only");
    // Saved with only Claude Code; Codex installed since: the next launch finds it without Check again.
    await page.getByRole("button", { name: "Continue" }).click();
    await until(async () => page.url().endsWith("#/"), { what: "projects home" });
    await close();
    await launch({}, join(dirname(userData), "userdata-claude-only"));
    check("a launch looks again: Codex installed since setup is found without Check again",
      await until(async () => (await db()).settings.codex?.version === "0.162.1", { timeout: 15_000, what: "Codex saved" }).catch(() => false));
    await close();
    await launch();
    await checkAgain(/are ready/);
  },
};

/* ---------------- main ---------------- */

await launch();
try {
  for (const ph of phases) {
    if (!run[ph]) throw new Error(`unknown phase ${ph}`);
    log(`── ${ph}`);
    try {
      await run[ph]();
    } catch (e) {
      check(`${ph} phase ran to the end`, false, e.message);
      await shot(`fail-${ph}`).catch(() => {});
    }
  }
} finally {
  check("no console errors in the renderer", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  check("main process stderr has no exceptions", mainErrors.length === 0, mainErrors.slice(0, 3).join(" | "));
  await close().catch((e) => log("close failed", e.message));
  writeFileSync(join(out, "results.json"), JSON.stringify({ results, consoleErrors, mainErrors }, null, 2));
  const failed = results.filter((r) => !r.ok);
  log(`${results.length - failed.length}/${results.length} passed${failed.length ? `; failed: ${failed.map((r) => r.name).join("; ")}` : ""}`);
  process.exitCode = failed.length ? 1 : 0;
}
