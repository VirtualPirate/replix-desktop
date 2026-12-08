#!/usr/bin/env node
// Builds a test film for a new style: its skeleton, filled with a real version's screens.
//   node compose.mjs <outDir> <skeleton.html> <page.html> <play.js>
// Writes <outDir>/index.html and copies the page's assets/ to <outDir>/assets/; nothing else.
//
// From <page.html> (any version a built-in style made) it takes, by the markers every skeleton has:
//   - the app's tokens: its first `:root {` block, up to the style's own "/* ---- The … look" comment
//   - the app's CSS: every `/* ---------------- <name>` section of its <style> except the style's own
//     (stage, engine, cursor, props, emphasis, title / outro, end card, the … look)
//   - its chrome script: from the "Shared chrome" comment block to the "Playback engine" one
//   - its app screens: every <section class="scene" data-scene="N"> in <body> (not the card-scene title/outro)
//   - its Google Fonts <link>s
// and puts them in <skeleton.html>: tokens in a second :root block after the skeleton's first, the CSS in place of
// the skeleton's placeholder "app shell" and "UI primitives" sections, the chrome script in place of its own, the
// screens in place of its example screens. <play.js> holds one `async function play() { … }` that replaces the
// skeleton's (up to the next line that is exactly `}`).
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const [outDir, skelPath, pagePath, playPath, ...extra] = process.argv.slice(2);
if (!playPath || extra.length) {
  console.error("usage: node compose.mjs <outDir> <skeleton.html> <page.html> <play.js>");
  process.exit(1);
}
const fail = (msg) => {
  console.error(`compose: ${msg}`);
  process.exit(1);
};
const read = (f) => {
  try {
    return readFileSync(f, "utf8").replace(/\r\n/g, "\n");
  } catch (e) {
    return fail(`can't read ${f}: ${e.message}`);
  }
};
let skel = read(skelPath);
const page = read(pagePath);
const play = read(playPath).trim();
if (!play.startsWith("async function play() {")) fail(`${playPath} must start with "async function play() {"`);
const warnings = [];

/** The index of the `}` that closes the `{` at i. */
function closing(s, i) {
  for (let d = 0; i < s.length; i++) {
    if (s[i] === "{") d++;
    else if (s[i] === "}" && --d === 0) return i;
  }
  return -1;
}
/** [start, end) of the <style> element's content. */
function styleRange(html, name) {
  const a = html.indexOf(">", html.indexOf("<style")) + 1;
  const b = html.indexOf("</style>", a);
  if (a <= 0 || b < 0) fail(`${name}: no <style> element`);
  return [a, b];
}
/** The CSS's `/* ---------------- <name>` sections: { name, start, end } in css offsets. */
function sections(css) {
  const heads = [...css.matchAll(/^\/\* -{8,} ?(.*?)(?: -{4,}.*)?$/gm)];
  return heads.map((m, i) => ({ name: m[1].replace(/\s*-*\s*\*\/\s*$/, "").trim(), start: m.index, end: heads[i + 1]?.index ?? css.length }));
}
const ENGINE = /^(stage|cursor|engine|emphasis|title \/ outro|end card|props|kinetic type|ui shots|the [\w-]+ look|optional: delivery)/i;
const SHELL = /^(app shell|ui primitives|primitives)\b/i;
/** The <section class="scene…" data-scene="…"> elements in <body> before its first <script>. */
function scenes(src) {
  const html = src.replace(/<!--[\s\S]*?-->/g, (c) => " ".repeat(c.length)); // comments describe scenes too
  const body = html.indexOf("<body");
  const end = html.indexOf("<script", body);
  const out = [];
  const open = /<section\b[^>]*>/g;
  open.lastIndex = body;
  for (let m; (m = open.exec(html)) && m.index < end; ) {
    if (!/class="[^"]*\bscene\b/.test(m[0]) || !/data-scene="/.test(m[0])) continue;
    const tags = /<\/?section\b[^>]*>/g;
    tags.lastIndex = m.index;
    let d = 0, t;
    while ((t = tags.exec(html))) if ((d += t[0][1] === "/" ? -1 : 1) === 0) break;
    if (!t) fail("a <section class=\"scene\"> is never closed");
    out.push({ start: m.index, end: t.index + t[0].length, n: /data-scene="([^"]*)"/.exec(m[0])[1], card: /card-scene/.test(m[0]) });
    open.lastIndex = t.index + t[0].length;
  }
  return out;
}
/** [start, end) of the chrome script: from the comment block naming "Shared chrome" to the one naming "Playback engine". */
function chrome(html, name) {
  const s = html.indexOf("<script", html.indexOf("<body"));
  const a = html.indexOf("Shared chrome", s);
  const b = html.indexOf("Playback engine", a);
  if (s < 0 || a < 0 || b < 0) fail(`${name}: no "Shared chrome" and "Playback engine" comment blocks in its script`);
  return [html.lastIndexOf("/*", a), html.lastIndexOf("/*", b)];
}

// ---- 1. play(), the skeleton's last part
{
  const a = skel.indexOf("async function play() {");
  const b = skel.indexOf("\n}\n", a);
  if (a < 0 || b < 0) fail(`${skelPath}: no "async function play() {" closed by a line that is exactly "}"`);
  skel = skel.slice(0, a) + play + "\n" + skel.slice(b + 3);
}

// ---- 2. the chrome script
{
  const [a, b] = chrome(page, pagePath);
  const [c, d] = chrome(skel, skelPath);
  skel = skel.slice(0, c) + page.slice(a, b).trimEnd() + "\n\n" + skel.slice(d);
}

// ---- 3. the screens
const ours = scenes(page).filter((s) => !s.card);
if (!ours.length) fail(`${pagePath}: no <section class="scene" data-scene="N"> screens`);
{
  const all = scenes(skel);
  const examples = all.filter((s) => !s.card);
  if (!examples.length) fail(`${skelPath}: no example <section class="scene" data-scene="N"> to replace`);
  for (const c of all.filter((s) => s.card))
    if (ours.some((s) => s.n === c.n)) warnings.push(`screen ${c.n} has the same data-scene as the skeleton's card scene: renumber one`);
  const text = ours.map((s) => page.slice(s.start, s.end)).join("\n\n    ");
  for (const s of examples.slice(1).reverse()) skel = skel.slice(0, s.start) + skel.slice(s.end).replace(/^[ \t]*\n/, "");
  skel = skel.slice(0, examples[0].start) + text + skel.slice(examples[0].end);
}

// ---- 4. the app's CSS, in place of the skeleton's placeholder shell
const kept = [];
{
  const [a, b] = styleRange(page, pagePath);
  const css = page.slice(a, b);
  let app = "";
  for (const s of sections(css)) if (!ENGINE.test(s.name)) (app += css.slice(s.start, s.end)), kept.push(s.name);
  const [c, d] = styleRange(skel, skelPath);
  const own = skel.slice(c, d);
  const shell = sections(own).filter((s) => SHELL.test(s.name));
  if (!shell.length) warnings.push(`the skeleton has no "app shell" or "UI primitives" section: the app's CSS went at the end of its <style>`);
  let out = own;
  for (const s of [...shell].reverse()) out = out.slice(0, s.start) + out.slice(s.end);
  const at = shell.length ? shell[0].start : out.length;
  out = out.slice(0, at) + app.trimEnd() + "\n\n" + out.slice(at);
  skel = skel.slice(0, c) + out + skel.slice(d);
}

// ---- 5. the app's tokens, after the skeleton's first :root block
{
  const a = page.indexOf(":root {");
  const b = closing(page, page.indexOf("{", a));
  if (a < 0 || b < 0) fail(`${pagePath}: no :root { … } block`);
  let body = page.slice(a + 7, b);
  const look = body.indexOf("/* ---- ");
  if (look >= 0) body = body.slice(0, look);
  const c = skel.indexOf(":root {");
  const d = closing(skel, skel.indexOf("{", c));
  if (c < 0 || d < 0) fail(`${skelPath}: no :root { … } block`);
  skel = skel.slice(0, d + 1) + `\n\n/* The try-on page's tokens (compose.mjs) */\n:root {${body.trimEnd()}\n}` + skel.slice(d + 1);
}

// ---- 6. the app's fonts
const fonts = [...page.matchAll(/<link\b[^>]*fonts\.googleapis\.com\/css2[^>]*>/g)].map((m) => m[0]).filter((l) => !skel.includes(l));
if (fonts.length) {
  const at = skel.indexOf("<style");
  skel = skel.slice(0, at) + fonts.join("\n") + "\n" + skel.slice(at);
}

// ---- write, and copy the images the screens load
mkdirSync(outDir, { recursive: true });
const html = join(outDir, "index.html");
writeFileSync(html, skel);
const assets = join(dirname(resolve(pagePath)), "assets");
let copied = 0;
if (existsSync(assets)) {
  rmSync(join(outDir, "assets"), { recursive: true, force: true });
  cpSync(assets, join(outDir, "assets"), {
    recursive: true,
    filter: (f) => {
      const st = lstatSync(f); // plain files and folders only: no links
      if (st.isFile()) copied++;
      return st.isFile() || st.isDirectory();
    },
  });
}
console.log(html);
console.log(`screens: ${ours.map((s) => s.n).join(", ")}`);
console.log(`app CSS sections: ${kept.join(" | ") || "none"}`);
console.log(`fonts added: ${fonts.length}; images copied: ${copied}`);
for (const w of warnings) console.log(`warning: ${w}`);
