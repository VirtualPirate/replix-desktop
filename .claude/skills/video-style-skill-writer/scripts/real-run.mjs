// One real v1 of a style, through the built app: a fresh profile, a project folder, the real agent.
// It costs real money and minutes: ask the user first. Build first (npx electron-vite build).
//
//   node real-run.mjs --style "<card label>" --prompt "<what to show>" --user-data <new dir> \
//     [--target <app repo>] [--repo <replix-desktop checkout>]
//
// --target defaults to $REPLIX_DEMO_TARGET: the repo the demo is made of.
//
// Prints the demo's model and effort, each progress step as it lands, then the outcome and the v1 folder
// (index.html, video.mp4, stills/, claude.log with the run's cost). Gives up after 60 minutes.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name, d) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
if (process.argv.includes("--help") || !arg("style") || !arg("prompt") || !arg("user-data") || !arg("target", process.env.REPLIX_DEMO_TARGET)) {
  console.log('usage: node real-run.mjs --style "<card label>" --prompt "<what to show>" --user-data <new dir> [--target <dir> (default $REPLIX_DEMO_TARGET)] [--repo <dir>]');
  process.exit(2);
}
const repo = resolve(arg("repo", join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")));
const userData = resolve(arg("user-data"));
const target = resolve(arg("target", process.env.REPLIX_DEMO_TARGET));
const require = createRequire(join(repo, "package.json"));
const { _electron } = require("playwright-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(5)}s`, ...a);
async function until(fn, { timeout = 60_000, what = "condition" } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(500);
  }
}

const env = { ...process.env, REPLIX_E2E: "1", REPLIX_USER_DATA: userData, REPLIX_PICK_FOLDER: target };
delete env.REPLIX_MODEL;
const app = await _electron.launch({ executablePath: require("electron"), args: ["--no-sandbox", repo], env, timeout: 60_000 });
const page = await app.firstWindow();
await page.waitForLoadState("domcontentloaded");
await page.setViewportSize({ width: 1440, height: 900 });
await sleep(1500);
const db = () => page.evaluate(() => window.replix.db.load());
const chat = () => page.getByRole("complementary", { name: "Chat" });

// A fresh profile: welcome, then setup (needs Claude Code installed and signed in).
if (page.url().includes("#/welcome")) await page.getByRole("button", { name: "Get started" }).click();
await sleep(800);
if (page.url().includes("#/setup")) {
  await until(async () => /Claude Code \d/.test(await page.locator("main").innerText()), { timeout: 30_000, what: "Claude Code detected" });
  await page.getByRole("button", { name: "Continue" }).click();
  await until(async () => page.url().endsWith("#/"), { what: "projects home" });
}
await page.evaluate(() => (location.hash = "#/new"));
await page.getByRole("button", { name: "Choose folder" }).click();
await until(async () => (await page.locator("main").innerText()).includes(target.split("/").pop()), { what: "folder picked" });
await page.getByRole("main").getByRole("button", { name: /Start|Create/ }).last().click();
await until(async () => /#\/p\/[^/]+\/d\/[^/]+$/.test(page.url()), { what: "workspace" });
const demoId = page.url().split("/").pop();
await sleep(800);
// The thread shows three style cards; any other style is picked in the style browser.
const styleCard = chat().getByRole("radiogroup", { name: "Style" }).getByRole("radio", { name: arg("style"), exact: true });
if (await styleCard.count()) await styleCard.click();
else {
  await chat().getByRole("button", { name: /^Browse all \d+ styles$/ }).click();
  const browser = page.getByRole("dialog", { name: "Choose a style" });
  await browser.getByRole("radio", { name: arg("style"), exact: true }).click();
  await browser.getByRole("button", { name: "Use this style" }).click();
}
await sleep(600);
const d0 = (await db()).demos.find((x) => x.id === demoId);
log("demo", demoId, "style", d0.style, "model", d0.model, "effort", d0.effort);
await page.getByRole("textbox", { name: "Message" }).fill(arg("prompt"));
await page.getByRole("button", { name: "Send", exact: true }).click();

const v1 = join(userData, "projects", d0.projectId, "demos", demoId, "v1");
let seen = 0;
for (const end = Date.now() + 60 * 60_000; ; await sleep(5000)) {
  for (const f of [join(v1, "progress.jsonl"), join(v1, "work", "progress.jsonl")]) {
    if (!existsSync(f)) continue;
    const lines = readFileSync(f, "utf8").trim().split("\n").filter(Boolean);
    for (const l of lines.slice(seen)) log("step:", JSON.parse(l).label);
    seen = Math.max(seen, lines.length);
  }
  const d = (await db()).demos.find((x) => x.id === demoId);
  const last = d.chat.at(-1);
  if (d.versions.length) { log("v1 done"); break; }
  if (last?.role === "error") { log("FAILED:", last.text, last.detail ?? ""); break; }
  if (Date.now() > end) { log("timed out after 60 min"); break; }
}
const cost = existsSync(join(v1, "claude.log")) ? readFileSync(join(v1, "claude.log"), "utf8").match(/"total_cost_usd":([0-9.]+)/g)?.at(-1) : null;
log("v1 folder:", v1, cost ? `(${cost})` : "");
await app.close();
