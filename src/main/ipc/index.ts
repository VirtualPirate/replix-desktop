// ipcMain handlers for every ReplixApi method. Channel = "<namespace>:<method>".
// Inputs come from the renderer: shapes are checked here, at the trust boundary.
import { isAbsolute } from "node:path";
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { Events, type DbChanges, type JobInputs, type MakeInput, type RenderInput } from "@shared/ipc";
import { EFFORTS, MODELS, OPTION_KEYS, STYLES, checkOptions } from "@shared/options";
import type { JobKind, OptionKey } from "@shared/types";
import { cancelJob, cancelJobsOf, listJobs, startJob } from "../claude";
import { detect } from "../cli";
import { codexModels, invalidateCodexModels } from "../codex-models";
import * as db from "../db";
import { allowed, pickFolder, reveal, saveFile } from "../files";
import * as updates from "../updater";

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
  if (c.settings !== undefined) for (const key of Object.keys(obj(c.settings, "settings"))) if (key !== "cli" && key !== "codex" && key !== "agent" && key !== "model" && key !== "effort") fail("setting");
  return c as DbChanges;
}

/** Rebuilds a job input from known keys only. Ids and the version become folder names; the model and effort reach argv, the style a path. */
async function checkJob(kind: unknown, input: unknown): Promise<[JobKind, JobInputs[JobKind]]> {
  if (kind !== "make" && kind !== "render") fail("job kind");
  const i = obj(input, "job input");
  const version = Number.isInteger(i.version) && (i.version as number) >= 1 ? (i.version as number) : fail("version");
  const base = { projectId: id(i.projectId, "projectId"), demoId: id(i.demoId, "demoId"), runId: id(i.runId, "runId"), version, options: checkOptions(i.options) };
  if (kind === "render") return [kind, { ...base, previous: await own(i.previous, "previous") } satisfies RenderInput];
  const agent = i.agent === "claude" || i.agent === "codex" ? i.agent : fail("agent");
  const catalog = agent === "codex" ? await codexModels() : MODELS.map((m) => ({ ...m, efforts: EFFORTS }));
  const chosen = catalog.find((m) => m.id === i.model) ?? fail("model");
  const model = chosen.id;
  const effort = chosen.efforts.find((e) => e.id === i.effort)?.id ?? fail("effort");
  const style = STYLES.find((s) => s.id === i.style)?.id ?? fail("style"); // picks the skill folder
  const prompt = typeof i.prompt === "string" ? i.prompt : fail("prompt"); // empty: only Length changed
  const history = Array.isArray(i.history) && i.history.length <= 5 && i.history.every((h) => typeof h === "string") ? (i.history as string[]) : fail("history");
  const changed = Array.isArray(i.changed) && i.changed.every((k) => OPTION_KEYS.includes(k)) ? (i.changed as OptionKey[]) : fail("changed");
  const folder = typeof i.folder === "string" && isAbsolute(i.folder) ? i.folder : fail("folder"); // make() reports a missing one
  const previous = i.previous === null ? null : await own(i.previous, "previous");
  return [kind, { ...base, folder, agent, model, effort, style, prompt, history, previous, changed } satisfies MakeInput];
}

/** Sends to every window (the UI listens; offscreen render windows ignore it). */
function broadcast(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
}

const win = (e: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender);

export function registerIpc(): void {
  ipcMain.handle("cli:detect", (_e, agent = "claude") => {
    if (agent !== "claude" && agent !== "codex") fail("agent");
    if (agent === "codex") invalidateCodexModels();
    return detect(agent);
  });

  ipcMain.handle("cli:models", (_e, refresh = false) => {
    if (typeof refresh !== "boolean") fail("refresh");
    return codexModels(refresh);
  });

  ipcMain.handle("db:load", () => db.load());
  ipcMain.handle("db:save", (_e, input) => {
    const changes = checkChanges(input);
    cancelJobsOf(changes.demos?.remove ?? [], changes.projects?.remove ?? []);
    db.save(changes);
  });

  ipcMain.handle("files:pickFolder", (e) => pickFolder(win(e)));
  ipcMain.handle("files:save", (e, input) => {
    const i = obj(input, "save input");
    return saveFile(win(e), { defaultName: str(i.defaultName, "defaultName"), from: str(i.from, "from") });
  });
  ipcMain.handle("files:reveal", (_e, path) => reveal(str(path, "path")));

  ipcMain.handle("jobs:start", async (_e, kind, input) => {
    const [k, i] = await checkJob(kind, input);
    return startJob(k, i, (e) => broadcast(Events.job, e));
  });
  ipcMain.handle("jobs:list", () => listJobs());
  ipcMain.handle("jobs:cancel", (_e, runId) => cancelJob(id(runId, "runId")));

  ipcMain.handle("updates:state", () => updates.snapshot());
  ipcMain.handle("updates:check", () => updates.check());
  ipcMain.handle("updates:install", () => updates.install());
  updates.startUpdates((s) => broadcast(Events.update, s));
}
