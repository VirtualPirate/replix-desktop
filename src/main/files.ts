// Folders, the save dialog, and the rx-file:// protocol that serves files under <userData> to the renderer.
import { app, BrowserWindow, dialog, protocol, shell } from "electron";
import { createReadStream, promises as fs, realpathSync } from "node:fs";
import { basename, extname, isAbsolute, join, relative, resolve } from "node:path";
import { Readable } from "node:stream";
import type { FolderInfo } from "@shared/ipc";
import { userData } from "./paths";

/** Folders never worth counting. */
const HEAVY_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "coverage", ".turbo", ".cache", "vendor", "target", ".venv", "venv", "__pycache__", ".svelte-kit", ".nuxt", ".output", ".idea", ".vscode"]);
const MAX_ENTRIES = 50_000;

export async function statFolder(path: string): Promise<FolderInfo | null> {
  const root = resolve(path);
  try {
    if (!(await fs.stat(root)).isDirectory()) return null;
  } catch {
    return null;
  }
  // ponytail: stops counting at 50k entries; the count is for display only.
  let fileCount = 0;
  let seen = 0;
  const queue = [root];
  while (queue.length && seen < MAX_ENTRIES) {
    const dir = queue.pop()!;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (++seen > MAX_ENTRIES) break;
      if (e.isDirectory()) {
        if (!HEAVY_DIRS.has(e.name)) queue.push(join(dir, e.name));
      } else if (e.isFile()) fileCount++;
    }
  }
  return { path: root, name: basename(root) || root, fileCount };
}

export async function pickFolder(win: BrowserWindow | null): Promise<FolderInfo | null> {
  const forced = process.env.REPLIX_PICK_FOLDER;
  if (forced) return statFolder(forced);
  const opts = { properties: ["openDirectory" as const, "createDirectory" as const] };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  return r.canceled || !r.filePaths[0] ? null : statFolder(r.filePaths[0]);
}

/** Save dialog (Downloads by default; REPLIX_SAVE_DIR skips it) that copies `from`. */
export async function saveFile(win: BrowserWindow | null, input: { defaultName: string; from: string }): Promise<string | null> {
  const name = basename(String(input.defaultName || "replix-export")) || "replix-export";
  if (!(await allowed(input.from))) throw new Error("File is outside Replix's folder");
  let dest: string | undefined;
  if (process.env.REPLIX_SAVE_DIR) {
    await fs.mkdir(process.env.REPLIX_SAVE_DIR, { recursive: true });
    dest = join(process.env.REPLIX_SAVE_DIR, name);
  } else {
    const opts = { defaultPath: join(app.getPath("downloads"), name) };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    dest = r.filePath;
  }
  await fs.copyFile(input.from, dest);
  return dest;
}

export const reveal = (path: string) => shell.showItemInFolder(resolve(path));

/* ---------------- rx-file:// ---------------- */

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4", ".png": "image/png", ".jpg": "image/jpeg", ".html": "text/html; charset=utf-8", ".json": "application/json",
};
const contentType = (path: string) => TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";

/** A single `bytes=` range → inclusive [start, end]; null = whole file; "bad" = 416. */
function parseRange(header: string | null | undefined, size: number): { start: number; end: number } | null | "bad" {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m) return null; // absent, or multi-range: serve the whole file
  let start: number, end: number;
  if (m[1] === "") {
    if (m[2] === "") return "bad";
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start > end || start >= size ? "bad" : { start, end };
}

/** Status, headers and the byte range to stream for a file request. */
async function fileResponse(path: string, rangeHeader: string | null | undefined) {
  const { size } = await fs.stat(path);
  const range = parseRange(rangeHeader, size);
  const headers: Record<string, string> = { "Content-Type": contentType(path), "Accept-Ranges": "bytes" };
  if (range === "bad") return { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` }, range: null };
  if (range) {
    headers["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
    headers["Content-Length"] = String(range.end - range.start + 1);
    return { status: 206, headers, range };
  }
  headers["Content-Length"] = String(size);
  return { status: 200, headers, range: size ? { start: 0, end: size - 1 } : null };
}

const inside = (root: string, p: string) => {
  const rel = relative(root, p);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};
const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
};

/** Only existing files under <userData> (symlinks resolved) may be served, copied out or rendered. */
export async function allowed(path: string): Promise<boolean> {
  const target = real(resolve(path));
  const root = real(userData());
  return target !== null && root !== null && inside(root, target);
}

const RX_SCHEME = "rx-file";

/** Must run before app ready. */
export function registerRxFileScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: RX_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
  ]);
}

/** rx-file://local/<url-encoded absolute path> → the file, with Range support so <video> can seek. */
export function handleRxFile(): void {
  protocol.handle(RX_SCHEME, async (req) => {
    try {
      let path = decodeURIComponent(new URL(req.url).pathname);
      if (process.platform === "win32") path = path.replace(/^\/([a-zA-Z]:)/, "$1");
      if (!(await allowed(path))) return new Response("Forbidden", { status: 403 });
      if (!(await fs.stat(path)).isFile()) return new Response("Not found", { status: 404 });
      const { status, headers, range } = await fileResponse(path, req.headers.get("range"));
      const body = range && req.method !== "HEAD" ? (Readable.toWeb(createReadStream(path, range)) as ReadableStream) : null;
      return new Response(body, { status, headers: { ...headers, "Access-Control-Allow-Origin": "*" } });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}
