// ipcMain handlers for every ReplixApi method. Channel = "<namespace>:<method>".
// Inputs come from the renderer: shapes are checked here, at the trust boundary.
import { isAbsolute } from "node:path";
import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from "electron";
import { Events, type AppInfo, type DbChanges, type JobInputs, type MakeInput, type RenderInput } from "@shared/ipc";
import { MODELS, OPTION_KEYS, checkOptions } from "@shared/options";
import type { JobKind, OptionKey } from "@shared/types";
import { cancelJob, listJobs, startJob } from "../claude";
import { detect } from "../cli";
import * as db from "../db";
import { allowed, pickFolder, reveal, saveFile, statFolder } from "../files";


function fail(what: string): never {
  throw new Error(`Invalid ${what}`);
}
const obj = (v: unknown, what: string) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(what));
const str = (v: unknown, what: string) => (typeof v === "string" && v.length > 0 ? v : fail(what));
const id = (v: unknown, what: string) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : fail(what));
const arr = (v: unknown, what: string) => (v === undefined || Array.isArray(v) ? ((v ?? []) as unknown[]) : fail(what));
/** An existing file under <userData> (an earlier version's index.html). */
const own = async (v: unknown, what: string) => ((await allowed(str(v, what))) ? (v as string) : fail(what));

function checkChanges(v: unknown): DbChanges {
  const c = obj(v, "changes");
  for (const key of ["projects", "demos"] as const) {
    if (c[key] === undefined) continue;
    const part = obj(c[key], key);
    for (const row of arr(part.upsert, `${key}.upsert`)) str(obj(row, key).id, `${key} id`);
    for (const id of arr(part.remove, `${key}.remove`)) str(id, `${key} id`);
  }
  for (const d of arr((c.demos as { upsert?: unknown[] } | undefined)?.upsert, "demos")) {
    const demo = obj(d, "demo");
    str(demo.projectId, "demo projectId");
    for (const key of ["chat", "versions", "changed"]) if (!Array.isArray(demo[key])) fail(`demo ${key}`);
    obj(demo.options, "demo options");
  }
  if (c.settings !== undefined) for (const key of Object.keys(obj(c.settings, "settings"))) if (key !== "cli" && key !== "model") fail("setting");
  return c as DbChanges;
}

/** Rebuilds a job input from known keys only. Ids and the version become folder names; the model reaches argv. */
async function checkJob(kind: unknown, input: unknown): Promise<[JobKind, JobInputs[JobKind]]> {
  if (kind !== "make" && kind !== "render") fail("job kind");
  const i = obj(input, "job input");
  const version = Number.isInteger(i.version) && (i.version as number) >= 1 ? (i.version as number) : fail("version");
  const base = { projectId: id(i.projectId, "projectId"), demoId: id(i.demoId, "demoId"), runId: id(i.runId, "runId"), version, options: checkOptions(i.options) };
  if (kind === "render") return [kind, { ...base, previous: await own(i.previous, "previous") } satisfies RenderInput];
  const model = MODELS.find((m) => m.id === i.model)?.id ?? fail("model");
  const prompt = typeof i.prompt === "string" ? i.prompt : fail("prompt"); // empty: only Length changed
  const history = Array.isArray(i.history) && i.history.length <= 5 && i.history.every((h) => typeof h === "string") ? (i.history as string[]) : fail("history");
  const changed = Array.isArray(i.changed) && i.changed.every((k) => OPTION_KEYS.includes(k)) ? (i.changed as OptionKey[]) : fail("changed");
  const folder = typeof i.folder === "string" && isAbsolute(i.folder) ? i.folder : fail("folder"); // make() reports a missing one
  const previous = i.previous === null ? null : await own(i.previous, "previous");
  return [kind, { ...base, folder, model, prompt, history, previous, changed } satisfies MakeInput];
}

/** Sends to every window (the UI listens; offscreen render windows ignore it). */
function broadcast(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

const win = (e: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender);

export function registerIpc(): void {
  const handle = (channel: string, fn: (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => ipcMain.handle(channel, (e, ...args) => fn(e, ...args));

  handle("app:info", (): AppInfo => ({ version: app.getVersion(), platform: process.platform, userDataDir: app.getPath("userData"), e2e: process.env.REPLIX_E2E === "1" }));
  handle("cli:detect", () => detect());

  handle("db:load", () => db.load());
  handle("db:save", (_e, changes) => db.save(checkChanges(changes)));

  handle("files:pickFolder", (e) => pickFolder(win(e)));
  handle("files:statFolder", (_e, path) => statFolder(str(path, "path")));
  handle("files:save", (e, input) => {
    const i = obj(input, "save input");
    return saveFile(win(e), { defaultName: str(i.defaultName, "defaultName"), from: str(i.from, "from") });
  });
  handle("files:reveal", (_e, path) => reveal(str(path, "path")));

  handle("jobs:start", async (_e, kind, input) => {
    const [k, i] = await checkJob(kind, input);
    return startJob(k, i, (e) => broadcast(Events.job, e));
  });
  handle("jobs:cancel", (_e, jobId) => cancelJob(str(jobId, "jobId")));
  handle("jobs:list", () => listJobs());

  handle("shell:openExternal", (_e, url) => openExternal(str(url, "url")));
}

/** Opens http(s)/mailto links in the default browser; anything else is refused. */
export async function openExternal(url: string): Promise<void> {
  const { protocol } = new URL(url);
  if (!["http:", "https:", "mailto:"].includes(protocol)) throw new Error("Only web links can be opened");
  await shell.openExternal(url);
}
