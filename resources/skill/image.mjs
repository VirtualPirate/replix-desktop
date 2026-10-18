#!/usr/bin/env node
// `tools.image`: copies an image the app shows from the user's repo into assets/ next to the page and prints the URL
// the page uses for it. Pages are rendered with their own folder as the base URL, and Replix carries assets/ along
// to every later version, so `assets/<name>` keeps working. Runs in Codex's sandbox too (reads anywhere, writes only
// its work/ folder). The name carries a hash of the bytes: two different `logo.png` never overwrite each other.
// Usage: node image.mjs <repo> <assets dir> <image path, absolute or relative to repo>
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path";

// Same types and size as the copy Replix makes of assets/ (src/main/claude/checks.ts).
const TYPES = /\.(png|jpe?g|gif|webp|avif|svg)$/i;
const LIMIT = 10 << 20;

const [repo, assets, file] = process.argv.slice(2);
const fail = (msg) => {
  console.error(`replix-image: ${msg}`);
  process.exit(2);
};
if (!file) fail("usage: <tools.image> <path of an image in repo>");
let src;
try {
  src = realpathSync(resolve(repo, file));
} catch {
  fail(`${file} doesn't exist`);
}
// After links are followed: a link in the repo can't reach a file outside it.
const rel = relative(realpathSync(repo), src);
if (rel.startsWith("..") || isAbsolute(rel)) fail(`${file} isn't in repo`);
if (!TYPES.test(src)) fail(`${file} isn't a png, jpg, gif, webp, avif or svg`);
const st = statSync(src);
if (!st.isFile() || st.size > LIMIT) fail(`${file} isn't an image file of at most 10 MB`);
const data = readFileSync(src);
const stem = basename(src, extname(src)).replace(/[^\w.-]+/g, "-");
const name = `${stem}-${createHash("sha256").update(data).digest("hex").slice(0, 8)}${extname(src).toLowerCase()}`;
mkdirSync(assets, { recursive: true });
writeFileSync(join(assets, name), data);
console.log(`assets/${name}`);
