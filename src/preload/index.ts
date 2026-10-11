// OWNER: backend core agent. Exposes window.replix (ReplixApi) — see src/shared/ipc.ts.
import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("replix", {});
