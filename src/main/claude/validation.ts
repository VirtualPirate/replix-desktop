// Codex cannot start Cocoa/Electron inside its sandbox. It requests only these host-owned checks.
import { constants, closeSync, copyFileSync, fstatSync, openSync, readSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export type CheckRequest = { id: string; operation: "timeline" | "frames"; times?: number[] };
export function readRegular(file: string, limit: number): Buffer {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) throw new Error("Validation input is not a regular file or is too large");
    const data = Buffer.alloc(limit + 1);
    let size = 0, n: number;
    while (size < data.length && (n = readSync(fd, data, size, data.length - size, null))) size += n;
    if (size > limit) throw new Error("Validation input is too large");
    return data.subarray(0, size);
  } finally { closeSync(fd); }
}
export function checkRequest(value: unknown): CheckRequest {
  const r = value as CheckRequest;
  if (!r || !/^[a-f0-9-]{36}$/.test(r.id) || !["timeline", "frames"].includes(r.operation)) throw new Error("Invalid validation request");
  if (r.operation === "frames" && (!Array.isArray(r.times) || !r.times.length || r.times.length > 12 || !r.times.every((t) => Number.isFinite(t) && t >= 0 && t <= 330))) throw new Error("Frames need 1–12 times between 0 and 330 seconds");
  if (Object.keys(r).some((k) => !["id", "operation", "times"].includes(k))) throw new Error("Unexpected validation argument");
  return r;
}
/** A unique protected response directory, outside the agent's writable version. */
export function validationBridge(dir: string, protectedDir: string, signal: AbortSignal, execute: (request: CheckRequest, signal: AbortSignal) => Promise<unknown>) {
  const prefix = ".replix-check.json.";
  const responseFile = join(protectedDir, "response.json");
  const ctrl = new AbortController();
  let pending: Promise<void> | undefined;
  const processRequest = async () => {
    const name = readdirSync(dir).find((n) => n.startsWith(prefix) && /^[a-f0-9-]{36}$/.test(n.slice(prefix.length)));
    if (!name) return;
    const requestFile = join(dir, name);
    const id = name.slice(prefix.length);
    let response: object;
    try {
      const request = checkRequest(JSON.parse(readRegular(requestFile, 2048).toString()));
      rmSync(requestFile, { force: true });
      if (id !== request.id) throw new Error("Mismatched validation request id");
      const result = await execute(request, AbortSignal.any([signal, ctrl.signal, AbortSignal.timeout(120_000)]));
      response = { id, result };
    } catch (e) { response = { id, error: String((e as Error).message).slice(0, 8000) }; }
    finally { rmSync(requestFile, { force: true }); }
    const tmp = join(protectedDir, randomUUID());
    writeFileSync(tmp, JSON.stringify(response));
    renameSync(tmp, responseFile + "." + name.slice(prefix.length));
  };
  const timer = setInterval(() => {
    if (!pending && !signal.aborted && !ctrl.signal.aborted) pending = processRequest().catch(() => {}).finally(() => { pending = undefined; });
  }, 100);
  return {
    responseFile,
    async stop() { clearInterval(timer); ctrl.abort(); await pending; },
  };
}
/** Publish without following a model-created destination symlink. */
export function publish(file: string, destination: string) {
  const tmp = destination + "." + randomUUID();
  copyFileSync(file, tmp, constants.COPYFILE_EXCL);
  try { renameSync(tmp, destination); } finally { rmSync(tmp, { force: true }); }
}
