#!/usr/bin/env node
// Static checks before Replix reads your output. Prints OK or one problem per line (exit 1).
//   node check.mjs view <view.html>
//   node check.mjs analysis <job.json>     checks <outDir>/analysis.json against the views
//   node check.mjs film <job.json>         checks <out.film> against its views
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

const [mode, file] = process.argv.slice(2);
const problems = [];
const bad = (msg) => problems.push(msg);
const read = (p) => readFileSync(p, "utf8");
const json = (p) => {
  try {
    return JSON.parse(read(p));
  } catch (e) {
    console.log(`${p}: not valid JSON (${e.message})`);
    process.exit(1);
  }
};
const kebab = (s) => typeof s === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);

/** data-target ids in a view, with problems of the view itself. */
function viewTargets(path, report = true) {
  if (!existsSync(path)) {
    bad(`${path}: missing`);
    return new Set();
  }
  const html = read(path);
  const ids = new Set();
  for (const m of html.matchAll(/<[a-zA-Z][^>]*\sdata-target\s*=\s*"([^"]*)"[^>]*>/g)) {
    const id = m[1];
    if (!report) {
      ids.add(id);
      continue;
    }
    if (!kebab(id)) bad(`${path}: data-target "${id}" is not kebab-case`);
    if (ids.has(id)) bad(`${path}: duplicate data-target "${id}"`);
    if (!/\sdata-label\s*=\s*"[^"]+"/.test(m[0])) bad(`${path}: data-target "${id}" has no data-label`);
    ids.add(id);
  }
  if (!report) return ids;
  if (ids.size < 5) bad(`${path}: only ${ids.size} data-target elements (aim for 10–35)`);
  if (/<script\b/i.test(html)) bad(`${path}: contains <script>`);
  if (/<link\b/i.test(html) || /@import/i.test(html)) bad(`${path}: contains <link>/@import (inline everything)`);
  const ext = html.match(/(?:src|href|xlink:href)\s*=\s*"(https?:)?\/\/[^"]*"|url\(\s*['"]?https?:[^)]*\)/i);
  if (ext) bad(`${path}: external URL ${ext[0].slice(0, 80)}`);
  if (!/width\s*:\s*1280px/.test(html) || !/height\s*:\s*720px/.test(html)) bad(`${path}: html/body must be width:1280px;height:720px`);
  for (const m of html.matchAll(/<svg\b[^>]*>/g))
    if (!/\b(width|height|class|style)\s*=/.test(m[0])) {
      bad(`${path}: an <svg> has no width/height/class (renders huge): ${m[0].slice(0, 80)}`);
      break;
    }
  return ids;
}

function checkAnalysis(job) {
  const a = json(join(job.outDir, "analysis.json"));
  const views = join(job.outDir, "views");
  for (const k of ["productName", "summary", "framework"]) if (typeof a[k] !== "string" || !a[k].trim()) bad(`${k}: missing`);
  if (typeof a.hasLogin !== "boolean") bad("hasLogin: must be true/false");
  if (a.summary && a.summary[0] !== a.summary[0].toLowerCase()) bad("summary: should start lowercase (reads after the name)");
  if (!Array.isArray(a.views) || !a.views.length) bad("views: need at least one");
  const max = job.limits?.maxViews ?? 8;
  if (a.views?.length > max) bad(`views: ${a.views.length} > maxViews ${max}`);
  const viewIds = new Set();
  for (const v of a.views ?? []) {
    if (!kebab(v.id)) bad(`views: id "${v.id}" is not kebab-case`);
    if (viewIds.has(v.id)) bad(`views: duplicate id "${v.id}"`);
    viewIds.add(v.id);
    for (const k of ["name", "path", "line", "defaultTarget"]) if (typeof v[k] !== "string" || !v[k]) bad(`views.${v.id}.${k}: missing`);
    if (!Array.isArray(v.sourceFiles) || !v.sourceFiles.length) bad(`views.${v.id}.sourceFiles: missing`);
    for (const f of v.sourceFiles ?? []) if (!existsSync(resolve(job.projectDir, f))) bad(`views.${v.id}.sourceFiles: ${f} not found in the project`);
    const ids = viewTargets(join(views, `${v.id}.html`));
    if (v.defaultTarget && ids.size && !ids.has(v.defaultTarget)) bad(`views.${v.id}.defaultTarget "${v.defaultTarget}" is not a data-target in ${v.id}.html`);
  }
  const screenIds = new Set();
  if (!Array.isArray(a.screens) || !a.screens.length) bad("screens: need at least one");
  for (const s of a.screens ?? []) {
    screenIds.add(s.id);
    if (!viewIds.has(s.view)) bad(`screens.${s.id}.view "${s.view}" is not a view id`);
  }
  if (!Array.isArray(a.features) || a.features.length < 3) bad("features: need 5–10");
  for (const f of a.features ?? []) if (!screenIds.has(f.screenId)) bad(`features.${f.id}.screenId "${f.screenId}" is not a screen id`);
  if (!Array.isArray(a.workflows) || !a.workflows.length) bad("workflows: need 3–8");
  for (const w of a.workflows ?? []) if (!Number.isInteger(w.steps) || w.steps < 1) bad(`workflows.${w.id}.steps must be a positive integer`);
  if (!Array.isArray(a.interactions) || a.interactions.length < 5) bad("interactions: need 15–40");
  const purposes = ["Product tour", "Onboarding", "Launch", "Feature update", "Sales"];
  if (!Array.isArray(a.suggestions) || a.suggestions.length !== 4) bad("suggestions: need exactly 4");
  for (const s of a.suggestions ?? []) {
    if (![15, 30, 45, 60, 90].includes(s.seconds)) bad(`suggestions "${s.label}": seconds must be 15, 30, 45, 60 or 90`);
    if (!purposes.includes(s.purpose)) bad(`suggestions "${s.label}": purpose must be one of ${purposes.join(", ")}`);
    if (!s.label || !s.prompt) bad("suggestions: label and prompt are required");
  }
  if (!Array.isArray(a.ideas) || a.ideas.length < 4) bad("ideas: need 8–12");
  for (const i of a.ideas ?? []) if (!i.label || !Array.isArray(i.match) || !i.match.length) bad(`ideas "${i.label}": label and match[] are required`);
}

function checkFilm(job) {
  const path = job.out?.film;
  const film = json(path);
  const base = dirname(path);
  const views = film.views ?? {};
  const targets = {};
  for (const [id, p] of Object.entries(views)) targets[id] = viewTargets(isAbsolute(p) ? p : join(base, p), false);
  for (const [id, p] of Object.entries(views)) if (!existsSync(isAbsolute(p) ? p : join(base, p))) bad(`views.${id}: ${p} not found`);
  if (!Array.isArray(film.scenes) || !film.scenes.length) bad("scenes: empty");
  if (job.scenes && film.scenes?.length !== job.scenes.length) bad(`scenes: ${film.scenes?.length} scenes, the job has ${job.scenes.length}`);
  (film.scenes ?? []).forEach((s, i) => {
    const n = `scene ${i + 1}`;
    if (!targets[s.view]) return bad(`${n}: view "${s.view}" is not in film.views`);
    if (s.fx?.target && !targets[s.view].has(s.fx.target) && !(s.steps ?? []).some((st) => st.do === "view"))
      bad(`${n}: fx.target "${s.fx.target}" is not a data-target in ${s.view}`);
    if (job.scenes?.[i] && Math.abs(job.scenes[i].duration - s.duration) > 0.01) bad(`${n}: duration ${s.duration} differs from the job (${job.scenes[i].duration})`);
    let current = s.view;
    let last = -1;
    for (const st of s.steps ?? []) {
      if (typeof st.at !== "number" || st.at < 0 || st.at > 1) bad(`${n}: step at=${st.at} must be 0–1`);
      if (st.at < last) bad(`${n}: steps must be in time order`);
      last = st.at;
      if (st.do === "view") {
        if (!targets[st.view]) bad(`${n}: step view "${st.view}" is not in film.views`);
        else current = st.view;
      } else if (st.target && !targets[current]?.has(st.target)) bad(`${n}: step ${st.do} target "${st.target}" is not in view ${current} at that time`);
    }
  });
}

if (mode === "view" && file) viewTargets(resolve(file));
else if (mode === "analysis" && file) checkAnalysis(json(file));
else if (mode === "film" && file) checkFilm(json(file));
else {
  console.log("usage: check.mjs view <view.html> | analysis <job.json> | film <job.json>");
  process.exit(2);
}
if (problems.length) {
  console.log(problems.join("\n"));
  process.exit(1);
}
console.log("OK");
