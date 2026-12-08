// Exposes window.replix (ReplixApi, src/shared/ipc.ts). Requires only "electron", so it runs sandboxed.
import { contextBridge, ipcRenderer, webUtils } from "electron";
import { Events, type ReplixApi } from "@shared/ipc";

const invoke =
  (channel: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args);

const api: ReplixApi = {
  e2e: process.env.REPLIX_E2E === "1",
  cli: { detect: invoke("cli:detect") as ReplixApi["cli"]["detect"] },
  db: {
    load: invoke("db:load") as ReplixApi["db"]["load"],
    save: invoke("db:save") as ReplixApi["db"]["save"],
    onFlush: (cb) => ipcRenderer.on(Events.flush, () => void cb().finally(() => ipcRenderer.send(Events.flushed))),
  },
  files: {
    pickFolder: invoke("files:pickFolder") as ReplixApi["files"]["pickFolder"],
    save: invoke("files:save") as ReplixApi["files"]["save"],
    pickSave: invoke("files:pickSave") as ReplixApi["files"]["pickSave"],
    exportInfo: invoke("files:exportInfo") as ReplixApi["files"]["exportInfo"],
    reveal: invoke("files:reveal") as ReplixApi["files"]["reveal"],
    addImage: invoke("files:addImage") as ReplixApi["files"]["addImage"],
    // rx-file://local/<absolute path, each segment URL-encoded>
    url: (path) => `rx-file://local${path.split("/").map(encodeURIComponent).join("/")}`,
    pathOf: (file) => webUtils.getPathForFile(file),
  },
  music: {
    list: invoke("music:list") as ReplixApi["music"]["list"],
    add: invoke("music:add") as ReplixApi["music"]["add"],
    rename: invoke("music:rename") as ReplixApi["music"]["rename"],
    remove: invoke("music:remove") as ReplixApi["music"]["remove"],
  },
  styles: {
    list: invoke("styles:list") as ReplixApi["styles"]["list"],
    pickVideo: invoke("styles:pickVideo") as ReplixApi["styles"]["pickVideo"],
    probe: invoke("styles:probe") as ReplixApi["styles"]["probe"],
    create: invoke("styles:create") as ReplixApi["styles"]["create"],
    rename: invoke("styles:rename") as ReplixApi["styles"]["rename"],
    remove: invoke("styles:remove") as ReplixApi["styles"]["remove"],
  },
  verify: {
    status: invoke("verify:status") as ReplixApi["verify"]["status"],
    send: invoke("verify:send") as ReplixApi["verify"]["send"],
    check: invoke("verify:check") as ReplixApi["verify"]["check"],
  },
  jobs: {
    start: invoke("jobs:start") as ReplixApi["jobs"]["start"],
    list: invoke("jobs:list") as ReplixApi["jobs"]["list"],
    cancel: invoke("jobs:cancel") as ReplixApi["jobs"]["cancel"],
    onEvent: (cb) => {
      const listener = (_e: unknown, payload: Parameters<typeof cb>[0]) => cb(payload);
      ipcRenderer.on(Events.job, listener);
      return () => ipcRenderer.removeListener(Events.job, listener);
    },
  },
  updates: {
    state: invoke("updates:state") as ReplixApi["updates"]["state"],
    check: invoke("updates:check") as ReplixApi["updates"]["check"],
    install: invoke("updates:install") as ReplixApi["updates"]["install"],
    onChange: (cb) => {
      const listener = (_e: unknown, payload: Parameters<typeof cb>[0]) => cb(payload);
      ipcRenderer.on(Events.update, listener);
      return () => ipcRenderer.removeListener(Events.update, listener);
    },
  },
};

contextBridge.exposeInMainWorld("replix", api);
