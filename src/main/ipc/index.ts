// ipcMain handlers for every ReplixApi method. Channel = "<namespace>:<method>".
// Inputs come from the renderer: shapes are checked here, at the trust boundary.
import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from "electron";
import { Events, type AppInfo, type DbChanges, type JobEvent, type JobInputs, type WatchInput } from "@shared/ipc";
import type { JobKind } from "@shared/types";
import { cancelJob, listJobs, startJob } from "../claude";
import { detect } from "../cli";
import * as db from "../db";
import { importAsset, pickFolder, reveal, saveFile, statFolder } from "../files";
import { link } from "../share";
import { setWatch } from "../watch";

const JOB_KINDS: JobKind[] = ["analyze", "plan", "chat", "reimagine", "describe", "film", "render", "refresh"];

function fail(what: string): never {
  throw new Error(`Invalid ${what}`);
}
const obj = (v: unknown, what: string) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(what));
const str = (v: unknown, what: string) => (typeof v === "string" && v.length > 0 ? v : fail(what));
const int = (v: unknown, what: string) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : fail(what));
const id = (v: unknown, what: string) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : fail(what));
const arr = (v: unknown, what: string) => (v === undefined || Array.isArray(v) ? ((v ?? []) as unknown[]) : fail(what));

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
    arr(demo.chat, "demo chat");
    arr(demo.versions, "demo versions");
  }
  if (c.settings !== undefined) obj(c.settings, "settings");
  return c as DbChanges;
}

/** Sends to every window (the UI listens; offscreen render windows ignore it). */
export function broadcast(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

const finished = new Set(["done", "error", "cancelled"]);
const recorded = new Set<string>();
/** Forwards a job's events to the UI and keeps its row in the jobs table. */
function emitJob(e: JobEvent): void {
  try {
    if (!recorded.has(e.jobId)) {
      recorded.add(e.jobId);
      db.jobStarted(e); // idempotent: a no-op when jobs:start already wrote the row
    }
    if (finished.has(e.type)) {
      recorded.delete(e.jobId);
      db.jobFinished(e.jobId, e.type as "done" | "error" | "cancelled", e.type === "error" ? e.message : undefined);
    }
  } catch (err) {
    console.error("[jobs] could not record", e.jobId, err);
  }
  broadcast(Events.job, e);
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
  handle("files:importAsset", (_e, input) => {
    const i = obj(input, "asset");
    return importAsset({ projectId: str(i.projectId, "projectId"), demoId: str(i.demoId, "demoId"), path: str(i.path, "path"), kind: str(i.kind, "kind") as never });
  });
  handle("files:save", (e, input) => {
    const i = obj(input, "save input");
    if (i.from === undefined && typeof i.text !== "string") fail("save input: from or text");
    return saveFile(win(e), { defaultName: str(i.defaultName, "defaultName"), from: i.from === undefined ? undefined : str(i.from, "from"), text: i.text as string | undefined });
  });
  handle("files:reveal", (_e, path) => reveal(str(path, "path")));

  handle("jobs:start", (_e, kind, input) => {
    if (!JOB_KINDS.includes(kind as JobKind)) fail("job kind");
    // Ids and version numbers become folder names that jobs create and delete: no path tricks.
    const ji = obj(input, "job input");
    for (const key of ["projectId", "demoId", "fromProjectId", "fromDemoId"] as const) if (key === "projectId" || ji[key] !== undefined) id(ji[key], key);
    for (const key of ["version", "fromVersion"] as const) if (ji[key] !== undefined) int(ji[key], key);
    const { jobId } = startJob(kind as JobKind, input as JobInputs[JobKind], emitJob);
    // Row now, before its first event (a job that already finished keeps its status: jobStarted never resets it).
    const i = input as { projectId: string; demoId?: string };
    if (!recorded.has(jobId)) db.jobStarted({ jobId, kind: kind as JobKind, projectId: i.projectId, demoId: i.demoId, startedAt: Date.now() });
    return { jobId };
  });
  handle("jobs:cancel", (_e, jobId) => cancelJob(str(jobId, "jobId")));
  handle("jobs:list", () => listJobs());

  handle("watch:set", (_e, input) => {
    const i = obj(input, "watch input");
    str(i.demoId, "demoId");
    str(i.folder, "folder");
    if (i.on && (!Array.isArray(i.sceneViews) || !Array.isArray(i.views))) fail("watch views");
    setWatch(i as WatchInput, (c) => broadcast(Events.watch, c));
  });

  handle("share:link", (_e, input) => {
    const i = obj(input, "share input");
    return link({ demoId: str(i.demoId, "demoId"), version: int(i.version, "version") });
  });

  handle("shell:openExternal", (_e, url) => openExternal(str(url, "url")));
}

/** Opens http(s)/mailto links in the default browser; anything else is refused. */
export async function openExternal(url: string): Promise<void> {
  const { protocol } = new URL(url);
  if (!["http:", "https:", "mailto:"].includes(protocol)) throw new Error("Only web links can be opened");
  await shell.openExternal(url);
}
