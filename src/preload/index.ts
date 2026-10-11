// Exposes window.replix (ReplixApi, src/shared/ipc.ts). Requires only "electron", so it runs sandboxed.
import { contextBridge, ipcRenderer, webUtils } from "electron";
import { Events, type ReplixApi } from "@shared/ipc";

const invoke =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args);

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

/** rx-file://local/<absolute path, each segment URL-encoded>. Windows "C:\a" → rx-file://local/C%3A/a. */
const fileUrl = (path: string) => {
  const p = path.replace(/\\/g, "/");
  return `rx-file://local${p.startsWith("/") ? "" : "/"}${p.split("/").map(encodeURIComponent).join("/")}`;
};

const api: ReplixApi = {
  app: { info: invoke("app:info") as ReplixApi["app"]["info"] },
  cli: { detect: invoke("cli:detect") as ReplixApi["cli"]["detect"] },
  db: {
    load: invoke("db:load") as ReplixApi["db"]["load"],
    save: invoke("db:save") as ReplixApi["db"]["save"],
  },
  files: {
    pickFolder: invoke("files:pickFolder") as ReplixApi["files"]["pickFolder"],
    statFolder: invoke("files:statFolder") as ReplixApi["files"]["statFolder"],
    pathFor: (file) => webUtils.getPathForFile(file),
    importAsset: invoke("files:importAsset") as ReplixApi["files"]["importAsset"],
    save: invoke("files:save") as ReplixApi["files"]["save"],
    reveal: invoke("files:reveal") as ReplixApi["files"]["reveal"],
    url: fileUrl,
  },
  jobs: {
    start: invoke("jobs:start") as ReplixApi["jobs"]["start"],
    cancel: invoke("jobs:cancel") as ReplixApi["jobs"]["cancel"],
    list: invoke("jobs:list") as ReplixApi["jobs"]["list"],
    onEvent: (cb) => on(Events.job, cb),
  },
  watch: {
    set: invoke("watch:set") as ReplixApi["watch"]["set"],
    onChange: (cb) => on(Events.watch, cb),
  },
  share: { link: invoke("share:link") as ReplixApi["share"]["link"] },
  shell: { openExternal: invoke("shell:openExternal") as ReplixApi["shell"]["openExternal"] },
};

contextBridge.exposeInMainWorld("replix", api);
