// Folders, the save dialog, and the rx-file:// protocol that serves files under <userData> (and the bundled
// audio samples) to the renderer.
import { app, BrowserWindow, dialog, net, protocol, shell } from "electron";
import { randomUUID } from "node:crypto";
import { promises as fs, realpathSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ExportInfo, FolderInfo } from "@shared/ipc";
import { export4kFile, imagesDir, userData } from "./paths";
import { sampleFile } from "./render/audio";

export async function pickFolder(win: BrowserWindow | null): Promise<FolderInfo | null> {
  const opts = { properties: ["openDirectory" as const, "createDirectory" as const] };
  const path = process.env.REPLIX_PICK_FOLDER ?? (win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)).filePaths[0];
  return path ? { path, name: basename(path) } : null;
}

/** Save dialog (Downloads by default; REPLIX_SAVE_DIR skips it with <dir>/<defaultName>): the picked path or null. */
async function savePath(win: BrowserWindow | null, defaultName: string): Promise<string | null> {
  const name = basename(String(defaultName || "replix-export")) || "replix-export";
  if (process.env.REPLIX_SAVE_DIR) {
    await fs.mkdir(process.env.REPLIX_SAVE_DIR, { recursive: true });
    return join(process.env.REPLIX_SAVE_DIR, name);
  }
  const opts = { defaultPath: join(app.getPath("downloads"), name) };
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
  return r.canceled || !r.filePath ? null : r.filePath;
}

/** Save dialog that copies `from`. */
export async function saveFile(win: BrowserWindow | null, input: { defaultName: string; from: string }): Promise<string | null> {
  if (!(await allowed(input.from))) throw new Error("File is outside Replix's folder");
  const dest = await savePath(win, input.defaultName);
  if (dest) await fs.copyFile(input.from, dest);
  return dest;
}

/** Paths pickSave returned that no export has written yet: the renderer can't name what an export overwrites. */
const picked = new Set<string>();
/** Whether pickSave returned `path`; it counts once. */
export const takePicked = (path: string) => picked.delete(path);

/** Save dialog only: where an export job will copy its file (jobs:start takes only a path from here). */
export async function pickSave(win: BrowserWindow | null, input: { defaultName: string }): Promise<string | null> {
  const dest = await savePath(win, input.defaultName);
  if (dest) picked.add(dest);
  return dest;
}

/** The size of a version's mp4 and of its kept 4K file (export4kFile), if one was made. */
export async function exportInfo(input: { video: string; html: string }): Promise<ExportInfo> {
  if (!(await allowed(input.video)) || !(await allowed(input.html))) throw new Error("File is outside Replix's folder");
  const path = export4kFile(input.html);
  return { hdBytes: (await fs.stat(input.video)).size, fourK: (await allowed(path)) ? { path, bytes: (await fs.stat(path)).size } : null };
}

export const reveal = (path: string) => shell.showItemInFolder(resolve(path));

/** A picture dropped on the chat → demos/<demoId>/images/<uuid>.<ext>, where a make job's job.json points the agent. */
export async function addImage(projectId: string, demoId: string, ext: string, data: ArrayBuffer): Promise<string> {
  const dir = imagesDir(projectId, demoId);
  await fs.mkdir(dir, { recursive: true });
  const file = join(dir, `${randomUUID()}.${ext}`);
  await fs.writeFile(file, Buffer.from(data));
  return file;
}

/* ---------------- rx-file:// ---------------- */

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

/** rx-file://local/<url-encoded absolute path> → the file, with Range support so <video> can seek.
 *  rx-file://sample/<voice|music>/<id> → a bundled file the Audio tab previews (sampleFile). */
export function handleRxFile(): void {
  protocol.handle(RX_SCHEME, async (req) => {
    const url = new URL(req.url);
    let path: string;
    if (url.host === "sample") {
      const [, kind = "", id = ""] = decodeURIComponent(url.pathname).split("/");
      const file = sampleFile(kind, id);
      if (!file) return new Response("Not found", { status: 404 });
      path = file;
    } else {
      // /C%3A/Users/… → C:\Users\… on Windows, /home/… on Linux and macOS
      try {
        path = fileURLToPath(`file://${url.pathname}`);
      } catch {
        return new Response("Bad path", { status: 400 });
      }
      if (!(await allowed(path))) return new Response("Forbidden", { status: 403 });
    }
    const res = await net.fetch(pathToFileURL(path).toString(), { method: req.method, headers: req.headers });
    // Chromium's file loader sends only the asked bytes, but as a 200 without Content-Range or Content-Length,
    // so <video> can't seek: make it a 206. ponytail: `bytes=a-` / `bytes=a-b` only (what <video> sends).
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "");
    if (!m) return res;
    const { size } = await fs.stat(path);
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    const headers = { "Content-Type": res.headers.get("content-type") ?? "", "Content-Range": `bytes ${m[1]}-${end}/${size}`, "Content-Length": String(end - Number(m[1]) + 1) };
    return new Response(res.body, { status: 206, headers });
  });
}
