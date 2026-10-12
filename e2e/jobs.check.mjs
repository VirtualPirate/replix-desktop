#!/usr/bin/env node
// Runs real jobs (analyze → plan → chat → film) inside the built app's main process and prints what
// they emit. Uses the real `claude` unless --fake. Build first: npx electron-vite build.
//   node e2e/jobs.check.mjs --folder <project> [--fake] [--from analyze|plan|chat|film] [--only <kind>]
//        [--user-data <dir>] [--brief "…"] [--seconds 45] [--chat "Make it shorter"] [--cancel-after <s>] [--silent]
// Results are saved in <user-data>/e2e-results/<kind>.json so later steps can be re-run alone (--from).
import { _electron } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, d) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const has = (name) => process.argv.includes(`--${name}`);
const folder = resolve(arg("folder", "/home/artaza-sameen/replix-demo-target"));
const userData = resolve(arg("user-data", join(tmpdir(), "replix-e2e-jobs")));
const brief = arg("brief", "A 45s product tour of Replix: pick a project folder, chat to plan the video, get the finished demo");
const seconds = Number(arg("seconds", 45));
const chatMsg = arg("chat", "Make it shorter");
const order = ["analyze", "plan", "chat", "film"];
const from = arg("from", "analyze");
const only = arg("only");
const steps = only ? [only] : order.slice(order.indexOf(from));
const results = join(userData, "e2e-results");
mkdirSync(results, { recursive: true });
const save = (k, v) => writeFileSync(join(results, `${k}.json`), JSON.stringify(v, null, 2));
const load = (k) => JSON.parse(readFileSync(join(results, `${k}.json`), "utf8"));

const settings = {
  voice: "ava", voiceFile: null, speed: "1", tone: "friendly", music: "soft-focus", musicFile: null, musicVolume: 30, narrationVolume: 80,
  duckMusic: true, soundEffects: "auto", captions: true, captionPreset: "minimal", captionFont: "sans", captionWeight: 500, captionCase: "normal",
  captionFill: "none", captionFillColor: "#000000", captionFillOpacity: 60, captionSize: 28, captionPosition: "bottom", captionX: 0, captionY: 0,
  captionColor: "#ffffff", subtitlesFile: null, brand: "none", logoFile: null, logoUrl: null,
};
// --silent: no narration/music (skips TTS) for fast render checks.
if (has("silent")) Object.assign(settings, { voice: "none", music: "none" });
const ids = { projectId: "e2e-proj", demoId: "e2e-demo" };
const briefObj = { prompt: brief, seconds, format: "16:9", purpose: "Product tour" };
let n = 0;
const toScene = (s) => ({ ...s, id: `s${++n}`, defaults: structuredClone(s), touched: [] });

/** Mirrors the renderer's storyboard ops, enough to check chat results. */
function applyOps(scenes, set, ops) {
  scenes = [...scenes];
  for (const o of ops) {
    if (o.op === "updateScene") scenes[o.index] = { ...scenes[o.index], ...o.patch };
    else if (o.op === "updateFx") scenes[o.index] = { ...scenes[o.index], fx: { ...scenes[o.index].fx, ...o.patch } };
    else if (o.op === "addScene") scenes.splice(o.at, 0, toScene(o.scene));
    else if (o.op === "deleteScene") scenes.splice(o.index, 1);
    else if (o.op === "moveScene") scenes.splice(o.to, 0, scenes.splice(o.from, 1)[0]);
    else if (o.op === "updateSettings") Object.assign(set, o.patch);
  }
  return scenes;
}

const electronPath = createRequire(import.meta.url)("electron");
const env = { ...process.env, REPLIX_E2E: "1", REPLIX_USER_DATA: userData };
if (has("fake")) env.REPLIX_CLAUDE_BIN = join(desktop, "e2e", "fake-claude.mjs");
const app = await _electron.launch({ executablePath: electronPath, args: [...(process.platform === "linux" ? ["--no-sandbox"] : []), desktop], env, timeout: 60_000 });
app.process().stderr?.on("data", (d) => process.env.E2E_VERBOSE && process.stderr.write(d));
await app.evaluate(() => new Promise((r) => (globalThis.__replixJobs ? r() : setTimeout(r, 2000))));
if (!(await app.evaluate(() => !!globalThis.__replixJobs))) throw new Error("No __replixJobs hook: is REPLIX_E2E honoured and src/main/claude imported?");

const cost = (log) => {
  try {
    const lines = readFileSync(log, "utf8").split("\n").filter((l) => l.includes('"type":"result"'));
    return lines.length ? JSON.parse(lines[lines.length - 1]).total_cost_usd ?? 0 : 0;
  } catch {
    return 0;
  }
};

async function run(kind, input) {
  const t0 = Date.now();
  const jobId = await app.evaluate(({}, [kind, input]) => {
    globalThis.__ev ??= [];
    return globalThis.__replixJobs.startJob(kind, input, (e) => globalThis.__ev.push(e)).jobId;
  }, [kind, input]);
  console.log(`\n▶ ${kind} (${jobId.slice(0, 8)})`);
  if (arg("cancel-after")) setTimeout(() => app.evaluate(({}, id) => globalThis.__replixJobs.cancelJob(id), jobId), Number(arg("cancel-after")) * 1000);
  let lastLog = "";
  let lastPct = -1;
  let text = "";
  for (;;) {
    await new Promise((r) => setTimeout(r, 700));
    const evs = await app.evaluate(({}, id) => {
      const mine = globalThis.__ev.filter((e) => e.jobId === id);
      globalThis.__ev = globalThis.__ev.filter((e) => e.jobId !== id);
      return mine;
    }, jobId);
    for (const e of evs) {
      const s = `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`;
      if (e.type === "log") {
        const cur = e.lines.filter((l) => l.state !== "waiting").map((l) => `${l.state === "done" ? "✓" : "…"} ${l.label}`).slice(-1)[0] ?? "";
        if (cur !== lastLog) console.log(`${s}  ${cur}`);
        lastLog = cur;
      } else if (e.type === "view") console.log(`${s}  view ${e.view.id} (${e.view.targets.length} targets) ${e.view.image}`);
      else if (e.type === "counts") console.log(`${s}  counts screens=${e.screens} features=${e.features} workflows=${e.workflows}`);
      else if (e.type === "progress") {
        const p = Math.floor(e.pct * 10);
        if (p !== lastPct) console.log(`${s}  progress ${Math.round(e.pct * 100)}% filming=${e.filming} filmed=${e.filmed}`);
        lastPct = p;
      } else if (e.type === "text") text += e.delta;
      else if (e.type === "done") {
        if (text) console.log(`      streamed: ${JSON.stringify(text)}`);
        console.log(`✔ ${kind} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
        save(kind, e.result);
        return e.result;
      } else if (e.type === "error" || e.type === "cancelled") {
        console.log(`✘ ${kind} ${e.type}: ${e.message ?? ""} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
        return null;
      }
    }
  }
}

const pdir = join(userData, "projects", ids.projectId);
const ddir = join(pdir, "demos", ids.demoId);
try {
  let analysis = steps[0] === "analyze" ? null : load("analyze");
  let scenes = steps.includes("plan") || !existsSync(join(results, "scenes.json")) ? null : load("scenes");
  const set = { ...settings };
  for (const step of steps) {
    if (step === "analyze") {
      analysis = await run("analyze", { ...ids, folder, appUrl: "" });
      if (!analysis) break;
      console.log(`  ${analysis.productName}, ${analysis.summary} · ${analysis.framework} · ${analysis.fileCount} files · login ${analysis.hasLogin}`);
      console.log(`  views: ${analysis.views.map((v) => `${v.id}(${v.targets.length})`).join(", ")}`);
      console.log(`  screens ${analysis.screens.length} · features ${analysis.features.length} · workflows ${analysis.workflows.length} · interactions ${analysis.interactions.length}`);
      for (const s of analysis.suggestions) console.log(`  suggestion: ${s.label} · ${s.seconds}s · ${s.purpose} — ${s.prompt}`);
      console.log(`  cost $${cost(join(pdir, "analysis", "claude.log")).toFixed(2)}`);
    } else if (step === "plan") {
      const r = await run("plan", { ...ids, analysis, brief: briefObj, settings: set });
      if (!r) break;
      scenes = r.scenes.map(toScene);
      save("scenes", scenes);
      for (const [i, s] of r.scenes.entries())
        console.log(`  ${i + 1}. "${s.title}" ${s.duration}s ${s.screen} — ${s.narration}\n     fx: zoom ${s.fx.zoom}, target ${s.fx.target}, cursor ${s.fx.cursor}/${s.fx.click}, hl ${s.fx.highlight}, callout ${s.fx.callout ? JSON.stringify(s.fx.calloutText) : "-"}, ${s.fx.transition}`);
      console.log(`  total ${r.scenes.reduce((t, s) => t + s.duration, 0)}s · cost $${cost(join(ddir, "logs", "plan.log")).toFixed(3)}`);
    } else if (step === "chat") {
      const r = await run("chat", { ...ids, analysis, phase: "storyboard", brief: briefObj, scenes, settings: set, history: [], message: chatMsg });
      if (!r) break;
      console.log(`  reply: ${r.reply}\n  ops: ${JSON.stringify(r.ops)}`);
      scenes = applyOps(scenes, set, r.ops);
      save("scenes", scenes);
      console.log(`  now ${scenes.length} scenes, ${scenes.reduce((t, s) => t + s.duration, 0)}s · cost $${cost(join(ddir, "logs", "chat.log")).toFixed(3)}`);
    } else if (step === "film") {
      const r = await run("film", { ...ids, version: 1, folder, analysis, login: { mode: null, email: "" }, brief: briefObj, scenes, settings: set, format: "16:9", basedOn: null });
      if (!r) break;
      console.log(`  ${JSON.stringify(r)}\n  cost $${cost(join(ddir, "v1", "claude.log")).toFixed(2)}`);
    } else if (step === "render") {
      // Teaser from version 1 (halved durations) as version 2, or --size 9x16|1x1 of version 1.
      const size = arg("size");
      const input = size
        ? { ...ids, fromVersion: 1, scenes, settings: set, format: size === "9x16" ? "9:16" : "1:1", sizeId: size }
        : { ...ids, fromVersion: 1, version: 2, scenes: scenes.map((s) => ({ ...s, duration: Math.max(2, Math.round(s.duration / 2)) })), settings: set, format: "16:9" };
      const r = await run("render", input);
      if (r) console.log(`  ${JSON.stringify(r)}`);
    } else if (step === "refresh") {
      const r = await run("refresh", { projectId: ids.projectId, folder, analysis, viewIds: [analysis.views[0].id], changedFiles: [analysis.views[0].sourceFiles[0] ?? "src/app/page.tsx"] });
      if (r) for (const v of r.views) console.log(`  ${v.id}: ${v.targets.length} targets, default ${v.defaultTarget}, ${v.image}`);
    } else if (step === "reimagine") {
      const r = await run("reimagine", { ...ids, analysis, scenes, index: 1 });
      if (r) console.log(`  was: "${scenes[1].title}" — ${scenes[1].narration}\n  now: "${r.scene.title}" — ${r.scene.narration}\n  fx: ${JSON.stringify(r.scene.fx)}`);
    } else if (step === "describe") {
      const r = await run("describe", { ...ids, analysis, scenes, at: 2, text: arg("describe", "Show the camera effects for one scene") });
      if (r) console.log(`  ${JSON.stringify(r.scene)}`);
    } else {
      console.log(`unknown step ${step}`);
    }
  }
} finally {
  await app.close().catch(() => {});
}
