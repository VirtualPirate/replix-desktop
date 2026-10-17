import { spawn } from "node:child_process";
import type { ModelInfo } from "@shared/types";
import { cliPath, shellEnv } from "./cli";
import { trackGroup } from "./children";

const TTL = 60_000;
let cached: { models: ModelInfo[]; at: number } | null = null;
let pending: Promise<ModelInfo[]> | null = null;
let generation = 0;

export function invalidateCodexModels() { cached = null; pending = null; generation++; }
const label = (id: string) => id === "xhigh" ? "Extra high" : id[0].toUpperCase() + id.slice(1);
export function parseModels(data: unknown): ModelInfo[] {
  if (!Array.isArray(data)) throw new Error("Codex returned an invalid model list");
  return data.filter((m) => { if (!m || typeof m !== "object") throw new Error("Codex returned invalid model metadata"); return !m.hidden; }).map((m) => {
    if (typeof m.model !== "string" || !m.model.trim() || m.model.length > 256 || typeof m.displayName !== "string" || typeof m.description !== "string" || !Array.isArray(m.supportedReasoningEfforts)) throw new Error("Codex returned invalid model metadata");
    const efforts = m.supportedReasoningEfforts.map((e: { reasoningEffort: string; description: string }) => {
      if (!e || typeof e !== "object" || typeof e.reasoningEffort !== "string" || !/^[a-z][a-z0-9_-]{0,31}$/.test(e.reasoningEffort) || typeof e.description !== "string") throw new Error("Codex returned invalid reasoning options");
      return { id: e.reasoningEffort, label: label(e.reasoningEffort), description: e.description };
    });
    if (!efforts.length || !efforts.some((e: { id: string }) => e.id === m.defaultReasoningEffort)) throw new Error("Codex returned an unsupported default reasoning level");
    return { id: m.model, label: m.displayName, description: m.description, efforts, defaultEffort: m.defaultReasoningEffort, isDefault: m.isDefault === true };
  });
}

/** One short-lived app-server; no thread or agent is created. */
export async function queryCodexModels(bin: string, env: NodeJS.ProcessEnv, timeout = 30_000): Promise<ModelInfo[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["app-server", "--listen", "stdio://", "-c", 'model_provider="openai"'], { env, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    const untrack = trackGroup(child.pid);
    let done = false, buffer = "", bytes = 0, stderr = "", requestId = 1;
    const models: ModelInfo[] = [], cursors = new Set<string>();
    const kill = () => { try { process.kill(-child.pid!, "SIGTERM"); } catch {} setTimeout(() => { if (child.exitCode === null && child.signalCode === null) { try { process.kill(-child.pid!, "SIGKILL"); } catch {} } }, 1000).unref(); };
    const finish = (error?: Error) => {
      if (done) return; done = true; clearTimeout(timer); child.stdin.end(); kill();
      if (error) reject(error); else resolve(models);
    };
    const timer = setTimeout(() => finish(new Error("Codex model discovery timed out. Try again.")), timeout);
    const send = (message: unknown) => child.stdin.write(JSON.stringify(message) + "\n");
    child.stdin.on("error", (e) => finish(e));
    child.on("error", (e) => finish(e));
    child.on("close", () => { untrack(); if (!done) finish(new Error(stderr.trim().slice(-500) || "Codex closed before returning its models. Update Codex and try again.")); });
    child.stderr.on("data", (s) => { stderr = (stderr + s).slice(-2000); });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (done) return;
      bytes += chunk.length; buffer += chunk;
      if (bytes > 2_000_000) return finish(new Error("Codex model response exceeded its limit"));
      let at: number;
      while ((at = buffer.indexOf("\n")) >= 0 && !done) {
        const line = buffer.slice(0, at); buffer = buffer.slice(at + 1);
        try {
          const message = JSON.parse(line);
          if (message.id !== requestId) continue;
          if (message.error) throw new Error(String(message.error.message || "Codex couldn't list models"));
          if (requestId === 1) {
            send({ method: "initialized", params: {} });
            send({ id: ++requestId, method: "model/list", params: { includeHidden: false, limit: 100 } });
          } else {
            models.push(...parseModels(message.result?.data));
            const cursor = message.result?.nextCursor;
            if (cursor != null) {
              if (typeof cursor !== "string" || cursors.has(cursor) || cursors.size >= 20) throw new Error("Codex returned invalid model pagination");
              cursors.add(cursor);
              send({ id: ++requestId, method: "model/list", params: { includeHidden: false, limit: 100, cursor } });
            } else {
              if (!models.length) throw new Error("Codex returned no available models. Sign in to Codex and try again.");
              if (new Set(models.map((m) => m.id)).size !== models.length) throw new Error("Codex returned duplicate model identifiers");
              finish();
            }
          }
        } catch (e) { finish(e instanceof Error ? e : new Error(String(e))); }
      }
    });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "replix", version: "0.0.2" }, capabilities: null } });
  });
}

export function codexModels(refresh = false): Promise<ModelInfo[]> {
  if (refresh) invalidateCodexModels();
  if (cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.models);
  if (pending) return pending;
  const current = generation;
  const request = (async () => {
    const bin = await cliPath("codex");
    if (!bin) throw new Error("Codex isn't installed. Check its status in Settings.");
    const models = await queryCodexModels(bin, await shellEnv());
    if (generation === current) cached = { models, at: Date.now() };
    return models;
  })();
  pending = request;
  void request.finally(() => { if (pending === request) pending = null; }).catch(() => {});
  return request;
}
