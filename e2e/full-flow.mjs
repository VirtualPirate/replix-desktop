#!/usr/bin/env node
// The whole Replix Desktop flow, driven like a user through the built app (Playwright for Electron),
// with checks printed as PASS/FAIL. Real `claude` by default (the quality run: analyze ≈ 10–12 min /
// ~$15, plan/chat/describe/reimagine cents each, film ≈ 5–8 min / ~$2, refresh ≈ 1 min / ~$0.5);
// --fake uses e2e/fake-claude.mjs (seconds, no cost) for UI regression runs.
//
//   npx electron-vite build
//   node e2e/full-flow.mjs --user-data <dir> [--target <project folder>] [--out <dir>] [--fake]
//        [--app dist/linux-unpacked/replix]   (test a packaged build instead of out/ via the dev electron)
//        (--fake without --target films a tiny generated folder that matches the fake analysis)
//        [--phases onboarding,project,analyze,brief,storyboard,chat,create,inspect,update,ready,
//                  sizes,share,watch,teaser,restart,settings,errors]
//        [--edit-file src/app/new/page.tsx --edit-from "Choose your project folder" --edit-to "Pick the folder with your code"]
//
// Every phase can be re-entered on the same --user-data (state lives in the app's DB), so a long run can
// be resumed: e.g. `--phases update,ready,sizes` after a finished `create`. Screenshots, frames and
// results.json go to --out (default <user-data>/../e2e-out). Saves land in <out>/saves (REPLIX_SAVE_DIR).
// The watch phase edits --edit-file in --target and always restores it.
// Needs: playwright (repo root node_modules or desktop), ffmpeg/ffprobe on PATH for `inspect`.
import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { _electron } = (() => {
  for (const p of ["playwright", join(desktop, "..", "node_modules", "playwright"), "playwright-core"]) {
    try {
      return require(p);
    } catch {}
  }
  throw new Error("playwright not found");
})();

const arg = (name, d) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const fake = process.argv.includes("--fake");
const packaged = arg("app") && resolve(arg("app"));
const userData = resolve(arg("user-data", join(desktop, "e2e-run", "userdata")));
const out = resolve(arg("out", join(dirname(userData), "e2e-out")));
// --fake without --target: a tiny folder laid out like the fake analysis (its views come from src/app/<view>/page.tsx).
const target = resolve(arg("target", fake ? join(out, "fake-target") : "/home/artaza-sameen/replix-demo-target"));
if (fake && !process.argv.includes("--target")) {
  for (const v of ["dashboard", "board", "task", "new-task"]) {
    mkdirSync(join(target, "src", "app", v), { recursive: true });
    writeFileSync(join(target, "src", "app", v, "page.tsx"), `export default function Page() {\n  return <h1>${v === "board" ? "Choose your project folder" : v}</h1>;\n}\n`);
  }
}
const shots = join(out, "shots");
const saves = join(out, "saves");
const ALL = "onboarding,project,analyze,brief,storyboard,chat,create,inspect,update,ready,sizes,share,watch,teaser,restart,settings,errors";
const phases = arg("phases", ALL).split(",");
const edit = { file: arg("edit-file", fake && !process.argv.includes("--target") ? "src/app/board/page.tsx" : "src/app/new/page.tsx"), from: arg("edit-from", "Choose your project folder"), to: arg("edit-to", "Pick the folder with your code") };
const BRIEF = "A 45 second product tour of Replix: pick a project folder, let Claude Code read it, plan the video in the chat, and get the finished demo video.";
for (const d of [userData, shots, saves]) mkdirSync(d, { recursive: true });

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
async function until(fn, { timeout = 60_000, every = 500, what = "condition" } = {}) {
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
async function launch() {
  const env = { ...process.env, REPLIX_E2E: "1", REPLIX_USER_DATA: userData, REPLIX_PICK_FOLDER: target, REPLIX_SAVE_DIR: saves };
  delete env.REPLIX_MODEL;
  if (fake) env.REPLIX_CLAUDE_BIN = join(desktop, "e2e", "fake-claude.mjs");
  const exe = packaged || join(desktop, "node_modules", "electron", "dist", "electron");
  app = await _electron.launch({ executablePath: exe, args: packaged ? ["--no-sandbox"] : ["--no-sandbox", desktop], env, timeout: 60_000 });
  app.process().stderr?.on("data", (d) => {
    const s = String(d);
    // Chromium's own noise (GPU/wayland) is not ours; exceptions from main are.
    if (/Error|exception|Unhandled/i.test(s) && !/^\[\d+:\d+\//m.test(s)) mainErrors.push(s.trim().slice(0, 400));
  });
  page = await app.firstWindow();
  page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 300)));
  page.on("pageerror", (e) => consoleErrors.push(`pageerror ${e.message}`.slice(0, 300)));
  await page.waitForLoadState("domcontentloaded");
  await sleep(1500);
}
async function close() {
  await app.close();
  await sleep(1500);
  const left = spawnSync("pgrep", ["-af", "--replix-render"], { encoding: "utf8" }).stdout.split("\n").filter((l) => l.includes(desktop) && !l.includes("pgrep"));
  check("no --replix-render processes left after closing", left.length === 0, left.join(" | "));
}
const shot = (name) => page.screenshot({ path: join(shots, `${name}.png`) });
// The renderer writes the DB debounced (300 ms): give it time to flush before reading.
const db = async () => (await sleep(450), page.evaluate(() => window.replix.db.load()));
const demo = async () => (await db()).demos.find((d) => d.id === state.demoId) ?? (await db()).demos[0];
const chat = () => page.getByRole("complementary", { name: "Chat with Replix" });
const tools = () => page.getByRole("complementary", { name: "Tools" });
const timeline = () => page.getByRole("region", { name: "Timeline" });
const canvas = () => page.getByRole("region", { name: "Canvas" });
const card = (n) => timeline().getByRole("button", { name: new RegExp(`^Scene ${n}:`) });
const radio = (group, name) => tools().getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true }).click();
const total = (d) => d.scenes.reduce((t, s) => t + s.duration, 0);
const jobsRunning = () => page.evaluate(async () => (await window.replix.jobs.list()).length);
const toastSeen = async (re, timeout) => until(async () => re.exec(await page.locator("body").innerText())?.[0], { timeout, every: 400, what: String(re) });

/** The demo under test: remembered in results so later runs reuse it. */
const stateFile = join(out, "state.json");
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};
const saveState = () => writeFileSync(stateFile, JSON.stringify(state, null, 2));
async function openDemo() {
  const d = await demo();
  if (!d) throw new Error("no demo yet: run the project phase first");
  Object.assign(state, { projectId: d.projectId, demoId: d.id });
  saveState();
  const want = `#/p/${d.projectId}/d/${d.id}`;
  if (!page.url().endsWith(want)) {
    await page.evaluate((h) => (location.hash = h), want);
    await sleep(2000);
  }
  return d;
}
/** Waits until the demo's film/render job saved a new version; returns its toast (if seen) and the demo. */
async function waitCreated(before, minutes) {
  const d = await until(async () => {
    const x = await demo();
    return x.versions.length > before && x.phase !== "creating" && x;
  }, { timeout: minutes * 60_000, every: 1000, what: "a new version" });
  const label = d.versions.at(-1).name ?? `v${d.versions.at(-1).number}`;
  const toast = await toastSeen(new RegExp(`Saved as (${label}|Version ${d.versions.at(-1).number})`), 5000).catch(() => null);
  return { toast, d };
}
const ffprobe = (f) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:format=duration", "-of", "json", f], { encoding: "utf8" }));

/* ---------------- phases ---------------- */

const run = {
  async onboarding() {
    if (!page.url().includes("#/welcome")) return log("onboarding already seen");
    await shot("01-welcome");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Get started" }).click();
    const txt = await until(async () => {
      const t = await page.locator("main").innerText();
      return /Claude Code \d/.test(t) && t;
    }, { timeout: 30_000, what: "Claude Code detected" });
    await shot("02-setup");
    check("setup finds Claude Code (version + path)", /Claude Code \d+\.\d+/.test(txt) && /claude/.test(txt.split("\n").find((l) => l.includes("/")) ?? ""), txt.replace(/\n+/g, " | "));
    await page.getByRole("button", { name: "Continue" }).click();
    await until(async () => page.url().endsWith("#/"), { what: "projects home" });
  },

  async project() {
    await page.evaluate(() => (location.hash = "#/new"));
    await page.getByRole("button", { name: "Choose folder" }).click();
    const label = await until(async () => /\S+ · \d+ files/.exec(await page.locator("main").innerText())?.[0], { what: "folder label" });
    await shot("04-new-project");
    check("folder picked shows name · N files", label.startsWith(basename(target)), label);
    await page.getByRole("button", { name: "Start my demo" }).click();
    await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()), { what: "workspace" });
    // The store reaches the DB debounced: wait for the new demo row.
    const id = page.url().split("/").pop();
    const d = await until(async () => (await db()).demos.find((x) => x.id === id), { what: "demo saved" });
    Object.assign(state, { projectId: d.projectId, demoId: d.id });
    saveState();
    check("Start my demo opens the workspace", true, page.url());
  },

  async analyze() {
    const d0 = await openDemo();
    if (d0.phase !== "understanding") return log("already analysed");
    const seen = new Set();
    let views = 0;
    let counts = "";
    const deadline = Date.now() + (fake ? 3 : 25) * 60_000;
    for (let i = 0; Date.now() < deadline; i++) {
      const c = await chat().innerText();
      for (const l of c.split("\n")) if (/^(Found|Detected|Mapped|Connected|Transcribing|Ready)/.test(l)) seen.add(l);
      views = Math.max(views, await canvas().locator("img").count().catch(() => 0));
      counts = (await canvas().getByRole("list", { name: "Found so far" }).innerText().catch(() => counts)).replace(/\n/g, " ");
      if (i % 60 === 10) await shot(`05-understanding-${i}`);
      if (/This is .+\. I found/.test(c) || /Try again/.test(c)) break;
      await sleep(1000);
    }
    await shot("06-understood");
    const d = await demo();
    const p = (await db()).projects.find((x) => x.id === d.projectId);
    check("reading-your-code log advanced live", seen.size >= 4, [...seen].join(" | "));
    check("view thumbnails appeared while reading", views > 0, `${views} images; counters ${counts}`);
    check("analysis finished: This is <product>…", !!p.analysis && /This is /.test(await chat().innerText()), p.analysis ? `${p.analysis.productName}, ${p.analysis.summary}` : "no analysis");
    check("login question only when the product has sign-in", (d.phase === "login") === !!p.analysis?.hasLogin, `phase ${d.phase}, hasLogin ${p.analysis?.hasLogin}`);
    check("product node shows the product name", (await canvas().innerText()).includes(p.analysis?.productName ?? "\u0000"));
  },

  async brief() {
    const d0 = await openDemo();
    if (d0.phase === "login") await chat().getByRole("button", { name: /sign in once/ }).click();
    if ((await demo()).phase !== "brief") return log("brief already done");
    const sugg = (await db()).projects.find((x) => x.id === d0.projectId).analysis.suggestions;
    check("product-specific suggestions", sugg.length === 4 && (await canvas().innerText()).includes(sugg[0].label), sugg.map((s) => s.label).join(", "));
    const cv = canvas();
    for (const [n, x] of [["30s", 1], ["60s", 1]]) await cv.getByRole("button", { name: n, exact: !!x }).click();
    await cv.getByRole("radio", { name: "9:16" }).or(cv.getByRole("button", { name: "9:16" })).first().click();
    await cv.getByRole("radio", { name: "16:9" }).or(cv.getByRole("button", { name: "16:9" })).first().click();
    await cv.getByRole("button", { name: "Onboarding", exact: true }).click();
    await cv.getByRole("button", { name: "Product tour", exact: true }).click();
    await page.locator("#composer").fill(BRIEF);
    await page.keyboard.press("Enter");
    await until(async () => /Planning your scenes/.test(await canvas().innerText()), { timeout: 10_000, what: "Planning your scenes…" }).then(
      () => check("Planning your scenes… shows", true),
      () => check("Planning your scenes… shows", false),
    );
    await until(async () => (await demo()).phase === "storyboard", { timeout: 5 * 60_000, what: "storyboard" });
    await sleep(1500);
    await shot("09-storyboard");
    const d = await demo();
    check("typed length wins over the chip (45s)", d.brief.seconds === 45 && Math.abs(total(d) - 45) <= 3, `brief ${d.brief.seconds}s, storyboard ${total(d)}s, ${d.scenes.length} scenes`);
    check("brief chips saved", d.brief.format === "16:9" && d.brief.purpose === "Product tour");
  },

  async storyboard() {
    await openDemo();
    // Preview effects: pause on scene 2 and step through the glide, the click and after.
    await card(2).click();
    if (await timeline().getByRole("button", { name: /Pause/ }).count()) await timeline().getByRole("button", { name: /Pause/ }).click();
    const prev = page.locator('[aria-label^="Preview, scene"]');
    for (const k of [1, 3]) {
      for (let i = 0; i < k; i++) await page.keyboard.press("ArrowRight");
      await sleep(600);
      await prev.screenshot({ path: join(shots, `10-preview-s2-${k}.png`) });
    }
    check("preview shows the selected scene", /scene 2 of/.test((await prev.getAttribute("aria-label")) ?? ""));
    // Scene tab
    const before = (await demo()).scenes[1];
    await tools().locator("#scene-title").fill("Choose your folder");
    await tools().locator("#scene-narration").fill("Choose your project folder and press Start my demo.");
    await tools().getByLabel("Duration value").fill("10");
    await tools().getByLabel("Duration value").press("Tab");
    await radio("Speed", "1.5x");
    await radio("Zoom", "Strong");
    await radio("Transition", "Zoom");
    await radio("Click effect", "Ring");
    await tools().getByRole("switch", { name: "Highlight clicked element" }).click();
    await tools().getByRole("switch", { name: "Show callout" }).click();
    await tools().locator("#callout-text").fill("One click to start");
    await radio("Callout position", "Top");
    await sleep(800);
    let s = (await demo()).scenes[1];
    check("scene tab edits apply", s.title === "Choose your folder" && s.duration === 10 && s.fx.zoom === "strong" && s.fx.callout && s.fx.speed === 1.5, JSON.stringify({ t: s.title, d: s.duration, fx: s.fx }));
    await tools().getByRole("radiogroup", { name: "Focus" }).getByRole("radio", { name: "Pick" }).click();
    await sleep(400);
    const bb = await prev.boundingBox();
    await page.mouse.click(bb.x + bb.width * 0.5, bb.y + bb.height * 0.45);
    await sleep(600);
    s = (await demo()).scenes[1];
    check("focus Pick sets a manual target and the preview stays on the scene", s.fx.focusMode === "manual" && /scene 2 of/.test((await prev.getAttribute("aria-label")) ?? ""), `${s.fx.target}`);
    await tools().locator("#scene-screen").selectOption({ index: 0 });
    await tools().getByRole("switch", { name: "Show cursor" }).click();
    await tools().getByRole("button", { name: "Reset scene" }).click();
    await sleep(800);
    s = (await demo()).scenes[1];
    check("Reset scene restores the plan", s.title === before.title && s.duration === before.duration && s.touched.length === 0);
    // Audio / Captions / Brand
    const tab = (n) => tools().getByRole("tab", { name: n }).click();
    await tab("Audio");
    await tools().locator("#voice").selectOption("leo");
    await radio("Voice speed", "1.2x");
    await tools().locator("#tone").selectOption("energetic");
    await tools().locator("#track").selectOption("calm-drive");
    await tools().getByRole("switch", { name: "Lower music during narration" }).click();
    await radio("Sound effects", "Off");
    await sleep(600);
    let st = (await demo()).settings;
    check("audio settings apply", st.voice === "leo" && st.speed === "1.2" && st.music === "calm-drive" && !st.duckMusic && st.soundEffects === "off");
    await tools().locator("#voice").selectOption("ava");
    await radio("Voice speed", "1x");
    await tools().locator("#tone").selectOption("friendly");
    await tools().locator("#track").selectOption("soft-focus");
    await tools().getByRole("switch", { name: "Lower music during narration" }).click();
    await radio("Sound effects", "Auto");
    await tab("Captions");
    await tools().getByRole("radio", { name: "Bold style" }).click();
    await tools().getByRole("radio", { name: "Boxed style" }).click();
    await tools().locator("#cap-font").selectOption("rounded");
    await tools().locator("#cap-font").selectOption("sans");
    await tools().getByLabel("Size value").fill("32");
    await tools().getByLabel("Size value").press("Tab");
    await tools().getByRole("radiogroup", { name: "Caption position" }).getByRole("radio", { name: "Top" }).click();
    await tools().getByRole("radiogroup", { name: "Caption position" }).getByRole("radio", { name: "Bottom" }).click();
    await tab("Brand");
    const fc = page.waitForEvent("filechooser");
    await tools().getByRole("button", { name: "Upload my logo" }).click();
    await (await fc).setFiles(writeAsset("logo.png"));
    await sleep(1200);
    st = (await demo()).settings;
    check("captions + logo upload apply", st.captionSize === 32 && st.captionFill === "solid" && st.brand === "upload" && st.logoUrl?.startsWith("data:image/png"));
    await tools().getByRole("button", { name: /^Remove / }).click();
    await radio("Logo", (await db()).projects.find((p) => p.id === state.projectId).name);
    // Reorder by drag, and back
    const order = async () => (await demo()).scenes.map((x) => x.id);
    const o0 = await order();
    const drag = async (from, to) => {
      const a = await card(from).boundingBox();
      const b = await card(to).boundingBox();
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(a.x + a.width / 2 + ((b.x - a.x) * i) / 12, a.y + a.height / 2, { steps: 1 });
      await page.mouse.up();
      await sleep(700);
    };
    await drag(3, 2);
    const o1 = await order();
    await drag(2, 3);
    check("drag reorders scenes", o1[1] === o0[2] && o1[2] === o0[1] && (await order()).join() === o0.join());
    // Add (pick + describe), delete, reimagine
    const n0 = (await demo()).scenes.length;
    await timeline().getByRole("button", { name: "Add scene" }).click();
    const dlg = page.getByRole("dialog", { name: "Add a scene" });
    await dlg.getByRole("tab", { name: "Pick a screen" }).click();
    await dlg.getByRole("radio").last().click();
    await dlg.getByRole("button", { name: "Add scene" }).click();
    await sleep(800);
    check("Add a scene · Pick a screen", (await demo()).scenes.length === n0 + 1);
    await timeline().getByRole("button", { name: "Add scene" }).click();
    await dlg.locator("#add-describe").fill("Show the version picker with saved versions");
    await dlg.getByRole("button", { name: "Add scene" }).click();
    await dlg.waitFor({ state: "hidden", timeout: 3 * 60_000 });
    check("Add a scene · Describe it (Claude)", (await demo()).scenes.length === n0 + 2);
    const menu = async (n, item) => {
      await card(n).hover();
      await timeline().getByRole("button", { name: `Scene ${n} options` }).click();
      await page.getByRole("menuitem", { name: item }).click();
    };
    await menu(n0 + 2, "Delete scene");
    await sleep(400);
    await menu(n0 + 1, "Delete scene");
    await sleep(600);
    check("Delete scene (menu above the playhead)", (await demo()).scenes.length === n0);
    const title3 = (await demo()).scenes[2].title;
    await menu(3, "Ask AI for another idea");
    await until(async () => /New idea for scene 3/.test(await chat().innerText()), { timeout: 3 * 60_000, what: "reimagine" });
    await sleep(600);
    check("Ask AI for another idea", (await demo()).scenes[2].title !== title3, (await demo()).scenes[2].title);
    await card(3).click();
    await tools().getByRole("tab", { name: "Scene" }).click();
    await tools().getByRole("button", { name: "Reset scene" }).click();
    await shot("19-storyboard-after-edits");
  },

  async chat() {
    await openDemo();
    for (const q of ["Make it shorter", "Add a closing scene", "Fade transitions", "Bigger captions", null]) {
      const before = await demo();
      if (q) await chat().getByRole("group", { name: "Quick replies" }).getByRole("button", { name: q }).click();
      else {
        await page.locator("#composer").fill("Bring the whole video back to about 45 seconds, and give the opening scene a gentle zoom.");
        await page.keyboard.press("Enter");
      }
      let streamed = false;
      await until(async () => {
        const live = await page.evaluate(async () => (await window.replix.jobs.list()).length);
        if (live && /Replix:\s*\n\s*\n?Done|Replix:\s*\n\s*\n?[A-Z]/.test((await chat().innerText()).slice(-400))) streamed = true;
        return !live && (await demo()).chat.length > before.chat.length + 1;
      }, { timeout: 3 * 60_000, every: 250, what: `chat: ${q}` });
      const d = await demo();
      const reply = d.chat.filter((m) => m.role === "ai").pop()?.text ?? "";
      const changed = JSON.stringify(d.scenes) !== JSON.stringify(before.scenes) || JSON.stringify(d.settings) !== JSON.stringify(before.settings);
      // The fake CLI only knows some requests; with it a reply is enough.
      check(`chat "${q ?? "free-form"}" → reply + storyboard change`, reply && (changed || fake), `${reply} [${d.scenes.length} scenes, ${total(d)}s, captions ${d.settings.captionSize}${streamed ? ", streamed" : ""}]`);
    }
    // Attachments through the composer's +
    for (const [file, key] of [["track.mp3", "musicFile"], ["captions.srt", "subtitlesFile"], ["logo.png", "logoFile"]]) {
      const fc = page.waitForEvent("filechooser");
      await chat().getByRole("button", { name: "Attach music, captions or a logo" }).click();
      await (await fc).setFiles(writeAsset(file));
      await sleep(600);
      await chat().getByRole("button", { name: "Send" }).click();
      await sleep(1500);
      check(`attachment ${file}`, (await demo()).settings[key] === file);
    }
    // Back to the bundled music, narration captions and the product's own brand for the real video.
    const tab = (n) => tools().getByRole("tab", { name: n }).click();
    await tab("Audio");
    await tools().getByRole("button", { name: "Remove track.mp3" }).click();
    await tab("Captions");
    await tools().getByRole("button", { name: "Remove captions.srt" }).click();
    await tab("Brand");
    await tools().getByRole("button", { name: "Remove logo.png" }).click();
    await tools().getByRole("radiogroup", { name: "Logo" }).getByRole("radio").nth(1).click();
    await sleep(800);
    await shot("26-after-chat");
  },

  async create() {
    const d0 = await openDemo();
    if (d0.versions.length) return log("already created v1");
    await page.locator("body").click({ position: { x: 700, y: 140 } });
    await page.keyboard.press("Control+Enter");
    await until(async () => (await demo()).phase === "creating", { timeout: 10_000, what: "creating" });
    const pills = new Set();
    let maxFilmed = 0;
    let bar = false;
    const end = Date.now() + 35 * 60_000;
    let toast = null;
    for (let i = 0; Date.now() < end; i++) {
      const pill = await canvas().locator("span.tabular").first().innerText().catch(() => "");
      if (/Scene \d+ of \d+ · \d+%/.test(pill)) pills.add(pill);
      bar ||= (await canvas().getByRole("progressbar", { name: "Video progress" }).count()) > 0;
      maxFilmed = Math.max(maxFilmed, await timeline().getByRole("button", { name: /, filmed$/ }).count());
      if (i % 120 === 30) await shot(`32-creating-${i}`);
      toast = /Saved as [^\n]+/.exec(await page.locator("body").innerText())?.[0] ?? null;
      if (toast || (await demo()).phase !== "creating") break;
      await sleep(500);
    }
    const d = await demo();
    await shot("33-done");
    check("creating: progress bar + Scene i of n · pct pill + filmed scenes", bar && pills.size > 2 && maxFilmed > 0, `${pills.size} pill states, e.g. ${[...pills].slice(-1)}; ${maxFilmed} filmed`);
    check("done: toast Saved as v1", toast === "Saved as v1", toast);
    const v = await page.locator("video").evaluate((el) => ({ src: el.currentSrc, w: el.videoWidth, h: el.videoHeight, dur: el.duration })).catch(() => null);
    check("the real mp4 plays in the canvas", v?.w === 1920 && v?.src.includes("/v1/out/video.mp4"), JSON.stringify(v));
    const k = Math.min(3, d.scenes.length);
    await card(k).click();
    await sleep(500);
    const t = await page.locator("video").evaluate((el) => el.currentTime).catch(() => -1);
    const startK = d.scenes.slice(0, k - 1).reduce((a, s) => a + s.duration, 0);
    check("timeline seeks the video", Math.abs(t - startK) < 2, `${t} vs ${startK}`);
    check("version picker shows v1", (await page.getByRole("button", { name: /choose a version/ }).innerText()).startsWith("v1"));
  },

  async inspect() {
    const d = await openDemo();
    const v = d.versions.find((x) => x.number === d.version) ?? d.versions.at(-1);
    const p = ffprobe(v.video);
    const vs = p.streams.find((s) => s.codec_type === "video");
    const as = p.streams.find((s) => s.codec_type === "audio");
    const dur = Number(p.format.duration);
    check("video is h264 1920×1080 with aac audio", vs?.codec_name === "h264" && vs.width === 1920 && vs.height === 1080 && as?.codec_name === "aac", JSON.stringify(p.streams));
    check("duration ≈ storyboard", Math.abs(dur - total({ scenes: v.scenes })) < 1.5, `${dur}s vs ${total({ scenes: v.scenes })}s`);
    const fdir = join(out, "frames");
    mkdirSync(fdir, { recursive: true });
    let start = 0;
    const blank = [];
    for (const [i, s] of v.scenes.entries()) {
      for (const k of [0.3, 0.7]) {
        const t = (start + s.duration * k).toFixed(2);
        const f = join(fdir, `v${v.number}-s${i + 1}-${t}.png`);
        execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", t, "-i", v.video, "-frames:v", "1", f]);
        // A frame with (almost) one grey level everywhere is a blank/broken frame.
        const g = execFileSync("ffmpeg", ["-loglevel", "error", "-i", f, "-vf", "scale=64:36,format=gray", "-f", "rawvideo", "-"]);
        const mean = g.reduce((a, b) => a + b, 0) / g.length;
        const sd = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length);
        if (sd < 4) blank.push(`${t}s`);
      }
      start += s.duration;
    }
    // Loudness per half second: narration windows vs music-only gaps.
    const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-i", v.video, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { maxBuffer: 1 << 26 });
    const win = 4000;
    const db = [];
    for (let i = 0; i + win * 2 <= pcm.length; i += win * 2) {
      let sum = 0;
      for (let j = 0; j < win; j++) sum += pcm.readInt16LE(i + j * 2) ** 2;
      db.push(20 * Math.log10(Math.sqrt(sum / win) / 32768 + 1e-9));
    }
    const sorted = [...db].filter((x) => x > -60).sort((a, b) => a - b);
    const loud = sorted[Math.floor(sorted.length * 0.95)];
    const bed = sorted[Math.floor(sorted.length * 0.25)];
    check("narration audible over a music bed", loud > -24 && bed > -40 && loud - bed > 4, `p95 ${loud?.toFixed(1)} dB, p25 ${bed?.toFixed(1)} dB`);
    check("no blank frames", blank.length === 0, blank.join(", "));
    log(`frames in ${fdir}`);
  },

  async update() {
    const d0 = await openDemo();
    if (d0.versions.length >= 2) return log("already have v2");
    await tools().getByRole("tab", { name: "Captions" }).click();
    await tools().getByLabel("Size value").fill(String(d0.settings.captionSize === 32 ? 30 : 32));
    await tools().getByLabel("Size value").press("Tab");
    await sleep(600);
    const d1 = await demo();
    check("edit after done → needs update", d1.needsUpdate && (await tools().getByRole("button", { name: "Update video" }).isEnabled()));
    await tools().getByRole("button", { name: "Update video" }).click();
    const { toast, d } = await waitCreated(d1.versions.length, 20);
    check("Create again → v2", toast === "Saved as v2" && d.version === 2, toast);
    const pick = async (n) => {
      await page.getByRole("button", { name: /choose a version/ }).click();
      await page.getByRole("menuitem", { name: new RegExp(`^v${n} ·`) }).click();
      await sleep(1000);
      return { v: (await demo()).version, src: await page.locator("video").evaluate((el) => el.currentSrc).catch(() => "") };
    };
    const a = await pick(1);
    const b = await pick(2);
    check("version picker switches v1/v2", a.v === 1 && a.src.includes("/v1/") && b.v === 2 && b.src.includes("/v2/"));
  },

  async ready() {
    const d = await openDemo();
    if (!d.ready) {
      await canvas().getByRole("button", { name: "Download" }).first().click();
      await until(async () => (await page.locator("[data-ready]").count()) > 0, { what: "ready state" });
    }
    await sleep(1500);
    await shot("38-ready");
    const files = () => readdirSync(saves);
    check("Download saves the mp4 and shows the ready state", files().some((f) => f.endsWith(`-v${d.version}.mp4`)), files().join(", "));
    const facts = await page.locator("[data-ready]").innerText();
    check("ready state: player + file facts", /\.mp4 · \d+:\d\d · 1080p · [\d.]+ MB/.test(facts) && (await page.locator("[data-ready] video").count()) === 1, facts.split("\n")[2]);
    const ready = page.locator("[data-ready]");
    await ready.getByRole("button", { name: "More" }).click();
    for (const l of ["Subtitles (.srt)", "Transcript", "Thumbnail"]) {
      await ready.getByRole("button", { name: l }).click();
      await sleep(1000);
    }
    check("More: .srt, .txt and thumbnail saved", [".srt", ".txt", ".jpg"].every((x) => files().some((f) => f.endsWith(x))), files().join(", "));
  },

  async sizes() {
    const d = await openDemo();
    await page.locator("[data-ready]").getByRole("button", { name: /Get other sizes/ }).click();
    const dlg = page.getByRole("dialog", { name: "Get other sizes" });
    const v = d.versions.find((x) => x.number === d.version);
    for (const s of ["9:16", "1:1"]) if (!v.sizes?.[s === "9:16" ? "9x16" : "1x1"]) await dlg.getByRole("checkbox", { name: new RegExp(s) }).click();
    if (await dlg.getByRole("button", { name: "Create" }).isEnabled()) await dlg.getByRole("button", { name: "Create" }).click();
    let progressed = false;
    await until(async () => {
      const vals = await dlg.getByRole("progressbar").evaluateAll((es) => es.map((e) => Number(e.getAttribute("aria-valuenow"))));
      if (vals.some((x) => x > 0 && x < 100)) progressed = true;
      return (await dlg.getByRole("button", { name: "Download" }).count()) === 2;
    }, { timeout: 15 * 60_000, every: 1000, what: "both sizes" });
    await shot("41-sizes-ready");
    const dls = dlg.getByRole("button", { name: "Download" });
    await dls.nth(0).click();
    await sleep(1200);
    await dls.nth(1).click();
    await sleep(1200);
    await page.keyboard.press("Escape");
    check("other sizes render with real progress", progressed);
    for (const [s, w, h] of [["9x16", 1080, 1920], ["1x1", 1080, 1080]]) {
      const f = readdirSync(saves).find((x) => x.endsWith(`-v${d.version}-${s}.mp4`));
      const st = f && ffprobe(join(saves, f)).streams.find((x) => x.codec_type === "video");
      check(`${s} downloaded at ${w}×${h}`, st?.width === w && st?.height === h, f);
    }
  },

  async share() {
    const d = await openDemo();
    await page.locator("[data-ready]").getByRole("button", { name: /Share a link/ }).click();
    const dlg = page.getByRole("dialog", { name: "Share a link" });
    const input = dlg.getByRole("textbox", { name: "Share link" });
    const link = await until(async () => await input.inputValue(), { what: "share link" });
    check("Before you share lists the film's findings", /Before you share/.test(await dlg.innerText()));
    await dlg.getByRole("radio", { name: "Only you" }).click();
    await sleep(500);
    const priv = await fetch(link).then(async (r) => ({ status: r.status, text: await r.text() }));
    const privVideo = await fetch(`${link}/video.mp4`, { headers: { Range: "bytes=0-99" } }).then((r) => r.status);
    check("private link says private, no video", priv.status === 200 && /private/i.test(priv.text) && privVideo === 404, `${priv.status} / video ${privVideo}`);
    await dlg.getByRole("radio", { name: "Anyone with the link" }).click();
    await dlg.getByRole("checkbox").click();
    await sleep(500);
    const page200 = await fetch(link).then((r) => r.status);
    const vid = await fetch(`${link}/video.mp4`, { headers: { Range: "bytes=0-1023" } }).then((r) => r.status);
    check("anyone with the link: page 200, video 206", page200 === 200 && vid === 206, `${link} ${page200}/${vid}`);
    await shot("43-share");
    await page.keyboard.press("Escape");
    void d;
  },

  async watch() {
    await openDemo();
    const file = join(target, edit.file);
    const original = readFileSync(file, "utf8");
    if (!original.includes(edit.from)) return check("watch: the edit target exists", false, `${edit.from} not in ${file}`);
    try {
      await page.locator("[data-ready]").getByRole("button", { name: /Keep it up to date/ }).click();
      const dlg = page.getByRole("dialog", { name: "Keep it up to date" });
      const sw = dlg.getByRole("switch");
      if ((await sw.getAttribute("aria-checked")) !== "true") await sw.click();
      await until(async () => /Checked just now/.test(await dlg.innerText()), { timeout: 10_000, what: "Checked just now" });
      check("Keep it up to date: on, Checked just now", true);
      await page.keyboard.press("Escape");
      const versions = (await demo()).versions.length;
      writeFileSync(file, original.replace(edit.from, edit.to));
      const msg = await until(async () => /Scene \d+ broke after your last change\./.exec(await chat().innerText())?.[0], { timeout: 30_000, what: "scene broke" });
      check("code change → chat says the scene broke", !!msg, msg);
      await chat().getByRole("button", { name: "Review update" }).last().click();
      const rev = page.getByRole("dialog", { name: "What changed since last time" });
      await until(async () => rev.getByRole("button", { name: "Approve" }).isEnabled(), { timeout: 20 * 60_000, every: 1000, what: "refresh job" });
      await sleep(800);
      await shot("48-review");
      check("Review update shows Current vs Updated (refresh job)", (await rev.locator("img").count()) >= 2);
      await rev.getByRole("button", { name: "Approve" }).click();
      const { d } = await waitCreated(versions, 25);
      check("Approve renders a new version with the updated screen", d.versions.length === versions + 1 && d.ready && d.versions.at(-1).scenes.some((s) => s.updated), `v${d.version}`);
    } finally {
      writeFileSync(file, original);
      log("restored", file);
    }
  },

  async teaser() {
    const d0 = await openDemo();
    const ready = page.locator("[data-ready]");
    if (!(await ready.getByRole("button", { name: "15s teaser" }).count())) await ready.getByRole("button", { name: "More" }).click();
    await ready.getByRole("button", { name: "15s teaser" }).click();
    const { toast, d } = await waitCreated(d0.versions.length, 15);
    const v = d.versions.find((x) => x.number === d.version);
    check("15s teaser → new version in the ready state", d.versions.length === d0.versions.length + 1 && v.name === "15s teaser" && d.ready && Math.abs((v.duration ?? 0) - 15) <= 2, `${toast}; ${v.duration}s`);
  },

  async restart() {
    const before = await db();
    await close();
    await launch();
    const after = await db();
    const sum = (s) => JSON.stringify({ p: s.projects.map((p) => [p.id, p.name, !!p.analysis]), d: s.demos.map((d) => [d.id, d.phase, d.chat.length, d.versions.length, d.settings]), set: s.settings });
    check("restart restores projects, demos, chat, versions, settings", sum(before) === sum(after));
    await page.evaluate(() => (location.hash = "#/"));
    await sleep(1500);
    await shot("50-home");
    check("projects home cards show thumbnails", (await page.getByRole("main").locator("img").count()) > 0);
    await page.getByRole("main").getByRole("link").filter({ hasText: "files" }).first().click();
    await sleep(1200);
    await shot("51-project");
    const demoNames = after.demos.filter((d) => d.projectId === state.projectId).map((d) => d.name);
    const projectText = await page.getByRole("main").innerText();
    check("project page lists its demos", demoNames.every((n) => projectText.includes(n)), demoNames.join(", "));
    // Project menu on the home page: duplicate, rename the copy, archive it, delete it.
    await page.evaluate(() => (location.hash = "#/"));
    await sleep(1000);
    const n = (await db()).projects.length;
    const optionsOf = (name) => page.getByRole("main").getByRole("button", { name: `${name} options` });
    const name = after.projects.find((p) => p.id === state.projectId).name;
    await optionsOf(name).first().click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await sleep(800);
    check("duplicate project", (await db()).projects.length === n + 1);
    await optionsOf(`${name} (copy)`).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("Replix copy");
    await page.getByRole("dialog").getByRole("button", { name: /Rename|Save/ }).click();
    await sleep(600);
    check("rename project", (await db()).projects.some((p) => p.name === "Replix copy"));
    await optionsOf("Replix copy").click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await sleep(600);
    check("archive project", (await db()).projects.find((p) => p.name === "Replix copy")?.archived === true);
    await page.evaluate(() => (location.hash = "#/?view=archived"));
    await sleep(800);
    await optionsOf("Replix copy").click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await sleep(600);
    check("delete project", !(await db()).projects.some((p) => p.name === "Replix copy") && (await db()).projects.length === n);
  },

  async settings() {
    await page.evaluate(() => (location.hash = "#/settings?tab=general"));
    await sleep(1000);
    const main = page.getByRole("main");
    await main.locator("#default-voice").selectOption("leo");
    await main.getByRole("radio", { name: "9:16" }).or(main.getByRole("button", { name: "9:16" })).first().click();
    await main.locator("#default-captions").click();
    await sleep(600);
    await shot("52-settings-general");
    // A new demo starts from the defaults.
    await page.evaluate((p) => (location.hash = `#/p/${p}`), state.projectId);
    await sleep(1000);
    await page.getByRole("main").getByRole("button", { name: "New demo" }).or(page.getByRole("main").getByRole("link", { name: "New demo" })).first().click();
    await sleep(1500);
    const nd = (await db()).demos.find((d) => page.url().endsWith(d.id));
    check("General defaults apply to a new demo", nd?.settings.voice === "leo" && nd?.brief.format === "9:16" && nd?.settings.captions === false, JSON.stringify({ v: nd?.settings.voice, f: nd?.brief.format, c: nd?.settings.captions }));
    await page.evaluate(() => (location.hash = "#/settings?tab=general"));
    await sleep(800);
    await main.locator("#default-voice").selectOption("ava");
    await main.getByRole("radio", { name: "16:9" }).or(main.getByRole("button", { name: "16:9" })).first().click();
    await main.locator("#default-captions").click();
    await page.evaluate(() => (location.hash = "#/settings?tab=claude"));
    await sleep(800);
    const txt = await main.innerText();
    await main.getByRole("button", { name: "Check again" }).click();
    await sleep(2500);
    await shot("53-settings-claude");
    check("Claude Code tab: version + path, Check again", /\d+\.\d+\.\d+/.test(txt) && /claude/.test(txt) && /\d+\.\d+\.\d+/.test(await main.innerText()), txt.replace(/\n+/g, " | ").slice(0, 160));
    // Leave the extra demo out of the way.
    if (nd) await page.evaluate((id) => window.replix.db.save({ demos: { remove: [id] } }), nd.id);
  },

  async errors() {
    await openDemo();
    const failing = join(out, "claude-fails.sh");
    writeFileSync(failing, "#!/bin/sh\necho 'boom' >&2\nexit 1\n", { mode: 0o755 });
    const original = await app.evaluate(({}, f) => {
      const was = process.env.REPLIX_CLAUDE_BIN ?? null;
      process.env.REPLIX_CLAUDE_BIN = f;
      return was;
    }, failing);
    try {
      const d = await demo();
      if (d.ready) await page.locator("[data-ready]").getByRole("button", { name: "Edit video" }).click();
      await page.locator("#composer").fill("Make the first scene one second longer.");
      await page.keyboard.press("Enter");
      await until(async () => (await chat().getByRole("button", { name: "Try again" }).count()) > 0, { timeout: 60_000, what: "error card" });
      await shot("54-error");
      check("a failing Claude Code shows an error card with Try again", true, (await chat().innerText()).split("\n").filter(Boolean).slice(-3).join(" | "));
    } finally {
      await app.evaluate(({}, was) => {
        if (was) process.env.REPLIX_CLAUDE_BIN = was;
        else delete process.env.REPLIX_CLAUDE_BIN;
      }, original);
    }
    const n = (await demo()).chat.length;
    await chat().getByRole("button", { name: "Try again" }).click();
    await until(async () => !(await jobsRunning()) && (await demo()).chat.length > n, { timeout: 3 * 60_000, what: "retry reply" });
    const last = (await demo()).chat.filter((m) => m.role === "ai").pop();
    check("Try again works once Claude Code is back", last && last.card !== "error", last?.text);
  },
};

/* ---------------- assets ---------------- */

function writeAsset(name) {
  const dir = join(out, "assets");
  mkdirSync(dir, { recursive: true });
  const f = join(dir, name);
  if (existsSync(f)) return f;
  if (name.endsWith(".mp3")) execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=330:duration=12", "-c:a", "libmp3lame", f]);
  else if (name.endsWith(".png")) execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0xB25CFF:s=128x128", "-frames:v", "1", f]);
  else writeFileSync(f, "1\n00:00:00,000 --> 00:00:04,000\nReplix turns your code into a demo video.\n");
  return f;
}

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
