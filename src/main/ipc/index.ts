// ipcMain handlers for every ReplixApi method. Channel = "<namespace>:<method>".
// Inputs come from the renderer: shapes are checked here, at the trust boundary.
import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { Events, type DbChanges, type ExportInput, type JobInputs, type MakeInput, type RenderInput, type StyleInput } from "@shared/ipc";
import { EFFORTS, IMAGE_TYPES, OPTION_KEYS, STYLES, USER_STYLE, USER_TRACK, VERIFY_EMAIL_TO_DOWNLOAD, checkOptions, isMusic, isUserTrack } from "@shared/options";
import type { JobKind, OptionKey, Style } from "@shared/types";
import { cancelJob, cancelJobsOf, endStyleJob, listJobs, startJob } from "../claude";
import { cliPath, detect } from "../cli";
import * as db from "../db";
import { addImage, allowed, exportInfo, pickFolder, pickSave, reveal, saveFile, takePicked } from "../files";
import { addMusic, removeMusic, renameMusic } from "../music";
import { skillDir } from "../paths";
import { createStyle, pickVideo, probeVideo, removeStyle, renameStyle } from "../styles";
import * as updates from "../updater";
import { checkLink, sendLink, verifiedEmail } from "../verify";

function fail(what: string): never {
  throw new Error(`Invalid ${what}`);
}
const obj = (v: unknown, what: string) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(what));
const str = (v: unknown, what: string) => (typeof v === "string" && v.length > 0 ? v : fail(what));
const id = (v: unknown, what: string) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : fail(what));
const arr = (v: unknown, what: string) => (v === undefined || Array.isArray(v) ? ((v ?? []) as unknown[]) : fail(what));
/** A user track's id (it names its file). */
const trackId = (v: unknown) => (typeof v === "string" && USER_TRACK.test(v) ? v : fail("track id"));
/** A user style's id (it names its folder). */
const styleId = (v: unknown) => (typeof v === "string" && USER_STYLE.test(v) ? v : fail("style id"));
/** A string of at most `max` characters (lengths after trimming are checked by styles.ts). */
const text = (v: unknown, max: number, what: string) => (typeof v === "string" && v.length <= max ? v : fail(what));
/** An email for the verify calls: trimmed and lower-cased, ≤ 254 characters (the server checks the rest). */
const email = (v: unknown) => (typeof v === "string" && v.trim().length <= 254 ? v.trim().toLowerCase() : fail("email"));
/** An existing file under <userData> (an earlier version's index.html). */
const own = async (v: unknown, what: string) => ((await allowed(str(v, what))) ? (v as string) : fail(what));

function checkChanges(v: unknown): DbChanges {
  const c = obj(v, "changes");
  for (const key of ["projects", "demos"] as const) {
    if (c[key] === undefined) continue;
    const part = obj(c[key], key);
    // Ids name folders (db.save removes <userData>/projects/<id>/…): plain ids only.
    for (const row of arr(part.upsert, `${key}.upsert`)) id(obj(row, key).id, `${key} id`);
    for (const r of arr(part.remove, `${key}.remove`)) id(r, `${key} id`);
  }
  for (const d of arr((c.demos as { upsert?: unknown[] } | undefined)?.upsert, "demos")) {
    const demo = obj(d, "demo");
    id(demo.projectId, "demo projectId");
    for (const key of ["chat", "versions", "changed"]) if (!Array.isArray(demo[key])) fail(`demo ${key}`);
    obj(demo.options, "demo options");
  }
  if (c.settings !== undefined) for (const key of Object.keys(obj(c.settings, "settings"))) if (!["cli", "codex", "model", "effort", "defaultMusic", "favoriteStyles"].includes(key)) fail("setting");
  // The default track: a `music` option, or null (DEFAULT_OPTIONS.music).
  const def = (c.settings as { defaultMusic?: unknown } | undefined)?.defaultMusic;
  if (def !== undefined && def !== null && !isMusic(def)) fail("defaultMusic");
  // Starred styles: STYLES ids or user style ids (by shape), each once.
  const fav = (c.settings as { favoriteStyles?: unknown } | undefined)?.favoriteStyles;
  const known = (s: unknown) => STYLES.some((x) => x.id === s) || (typeof s === "string" && USER_STYLE.test(s));
  if (fav !== undefined && !(Array.isArray(fav) && fav.every(known) && new Set(fav).size === fav.length)) fail("favoriteStyles");
  return c as DbChanges;
}

/** Rebuilds a job input from known keys only. Ids and the version become folder names; the model (it picks the agent) and effort reach argv, the style a path, an export's `to` a file it writes. */
async function checkJob(kind: unknown, input: unknown): Promise<[JobKind, JobInputs[JobKind]]> {
  if (kind !== "make" && kind !== "render" && kind !== "export" && kind !== "style") fail("job kind");
  const i = obj(input, "job input");
  if (kind === "style") return [kind, await checkStyleJob(i)];
  const version = Number.isInteger(i.version) && (i.version as number) >= 1 ? (i.version as number) : fail("version");
  const base = { projectId: id(i.projectId, "projectId"), demoId: id(i.demoId, "demoId"), runId: id(i.runId, "runId"), version, options: checkOptions(i.options) };
  if (kind === "render") return [kind, { ...base, previous: await own(i.previous, "previous") } satisfies RenderInput];
  // `to` (what the copy overwrites) only as files.pickSave returned it, once.
  if (kind === "export") return [kind, { ...base, html: await own(i.html, "html"), to: typeof i.to === "string" && takePicked(i.to) ? i.to : fail("to") } satisfies ExportInput];
  // Any plain id: Codex's models come from its CLI (one it doesn't know fails the run); not Claude Code's is Codex's.
  const model = typeof i.model === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(i.model) ? i.model : fail("model");
  const effort = EFFORTS.find((e) => e.id === i.effort)?.id ?? fail("effort");
  const style = checkStyle(i.style); // picks the skill folder
  const prompt = typeof i.prompt === "string" ? i.prompt : fail("prompt"); // empty: only Length or Frame changed
  const history = Array.isArray(i.history) && i.history.length <= 5 && i.history.every((h) => typeof h === "string") ? (i.history as string[]) : fail("history");
  const images = await Promise.all(arr(i.images, "images").map((p) => own(p, "image")));
  const changed = Array.isArray(i.changed) && i.changed.every((k) => OPTION_KEYS.includes(k)) ? (i.changed as OptionKey[]) : fail("changed");
  const folder = typeof i.folder === "string" && isAbsolute(i.folder) ? i.folder : fail("folder"); // make() reports a missing one
  const previous = i.previous === null ? null : await own(i.previous, "previous");
  return [kind, { ...base, folder, model, effort, style, prompt, history, images, previous, changed } satisfies MakeInput];
}

/** A built-in style, or a user style with a finished pass whose skill is still there (removed is fine, as music). */
function checkStyle(v: unknown): Style {
  const builtin = STYLES.find((s) => s.id === v)?.id;
  if (builtin) return builtin;
  const s = db.getStyle(styleId(v));
  if (!s || s.pass < 1 || !existsSync(skillDir(s.id))) throw new Error("This style was deleted. Pick another style.");
  return s.id;
}

/** A pass of a user style: the next one (or the same again: a retry), no other job on it, and Claude Code here. */
async function checkStyleJob(i: Record<string, unknown>): Promise<StyleInput> {
  const s = db.getStyle(styleId(i.styleId));
  if (!s || s.removed) fail("style");
  const pass = i.pass === s.pass + 1 ? s.pass + 1 : fail("pass");
  const prompt = text(i.prompt, 2000, "prompt");
  if (listJobs().some((j) => j.kind === "style" && j.demoId === s.id)) throw new Error("This style is already being made.");
  if (!(await cliPath("claude"))) throw new Error("Making a style needs Claude Code.");
  return { styleId: s.id, runId: id(i.runId, "runId"), pass, prompt };
}

/** Sends to every window (the UI listens; offscreen render windows ignore it). */
function broadcast(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

const win = (e: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender);

export function registerIpc(): void {
  ipcMain.handle("cli:detect", () => detect());

  ipcMain.handle("db:load", () => db.load());
  ipcMain.handle("db:save", (_e, input) => {
    const changes = checkChanges(input);
    cancelJobsOf(changes.demos?.remove ?? [], changes.projects?.remove ?? []);
    db.save(changes);
  });

  ipcMain.handle("files:pickFolder", (e) => pickFolder(win(e)));
  ipcMain.handle("files:save", (e, input) => {
    // The renderer opens the verify dialog first; this is the backstop.
    if (VERIFY_EMAIL_TO_DOWNLOAD && !verifiedEmail()) throw new Error("Verify your email to download.");
    const i = obj(input, "save input");
    return saveFile(win(e), { defaultName: str(i.defaultName, "defaultName"), from: str(i.from, "from") });
  });
  ipcMain.handle("files:pickSave", (e, input) => {
    // Export… › 4K's save: the same backstop (an export job copies only to a path from here).
    if (VERIFY_EMAIL_TO_DOWNLOAD && !verifiedEmail()) throw new Error("Verify your email to download.");
    return pickSave(win(e), { defaultName: str(obj(input, "save input").defaultName, "defaultName") });
  });
  ipcMain.handle("files:exportInfo", (_e, input) => {
    const i = obj(input, "export info input");
    return exportInfo({ video: str(i.video, "video"), html: str(i.html, "html") });
  });
  ipcMain.handle("files:reveal", (_e, path) => reveal(str(path, "path")));
  ipcMain.handle("files:addImage", (_e, input) => {
    const i = obj(input, "image");
    // The type picks the file extension: one of IMAGE_TYPES' own keys only.
    const ext = typeof i.type === "string" && Object.hasOwn(IMAGE_TYPES, i.type) ? IMAGE_TYPES[i.type] : fail("image type");
    return addImage(id(i.projectId, "projectId"), id(i.demoId, "demoId"), ext, i.data instanceof ArrayBuffer ? i.data : fail("image data"));
  });

  ipcMain.handle("music:list", () => db.listMusic());
  ipcMain.handle("music:add", (_e, input) => {
    const i = obj(input, "music");
    const name = typeof i.name === "string" && i.name.length <= 255 ? i.name : fail("file name");
    const data = i.data instanceof ArrayBuffer && i.data.byteLength <= 200 * 1024 * 1024 ? i.data : fail("music data");
    return addMusic(name, data);
  });
  ipcMain.handle("music:rename", (_e, id, name) => renameMusic(trackId(id), typeof name === "string" ? name : fail("name")));
  ipcMain.handle("music:remove", (_e, id) => removeMusic(trackId(id)));

  ipcMain.handle("styles:list", () => db.listStyles());
  ipcMain.handle("styles:pickVideo", (e) => pickVideo(win(e)));
  ipcMain.handle("styles:probe", (_e, path) => probeVideo(str(path, "path")));
  ipcMain.handle("styles:create", async (_e, input) => {
    const i = obj(input, "style");
    const t = obj(i.tryOn, "tryOn");
    const path = typeof i.path === "string" && isAbsolute(i.path) ? i.path : fail("path");
    // The version it is tried on: a page under <userData> (the job renders it), its options, its title.
    const tryOn = { html: await own(t.html, "tryOn html"), options: checkOptions(t.options), title: text(t.title, 200, "tryOn title") };
    return createStyle({ path, label: text(i.label, 200, "name"), short: text(i.short, 200, "name"), description: text(i.description, 1000, "description"), tryOn });
  });
  ipcMain.handle("styles:rename", (_e, id, input) => {
    const i = obj(input, "name");
    return renameStyle(styleId(id), { label: text(i.label, 200, "name"), short: text(i.short, 200, "name") });
  });
  ipcMain.handle("styles:remove", async (_e, id) => {
    await endStyleJob(styleId(id)); // its folder may go next
    removeStyle(id);
  });

  ipcMain.handle("verify:status", () => verifiedEmail());
  ipcMain.handle("verify:send", (_e, v) => sendLink(email(v)));
  ipcMain.handle("verify:check", (_e, v) => checkLink(email(v)));

  ipcMain.handle("jobs:start", async (_e, kind, input) => {
    const [k, i] = await checkJob(kind, input);
    // A user track must still have its file (removed from the library is fine: the demo keeps it).
    if ("options" in i && isUserTrack(i.options.music)) {
      const t = db.getMusic(i.options.music);
      if (!t || !existsSync(t.file)) throw new Error("This track was removed from your music. Pick another in Audio.");
    }
    return startJob(k, i, (e) => broadcast(Events.job, e));
  });
  ipcMain.handle("jobs:list", () => listJobs());
  ipcMain.handle("jobs:cancel", (_e, runId) => cancelJob(id(runId, "runId")));

  ipcMain.handle("updates:state", () => updates.snapshot());
  ipcMain.handle("updates:check", () => updates.check());
  ipcMain.handle("updates:install", () => updates.install());
  updates.startUpdates((s) => broadcast(Events.update, s));
}
