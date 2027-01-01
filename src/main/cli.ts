// Finds the agents' CLIs (Claude Code, Codex). GUI-launched apps get a short PATH, so the user's
// login shell is asked for its PATH too (shellEnv, also used to spawn the agents).
import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { AGENTS, agentOf, modelLabel } from "@shared/options";
import type { Agent, Cli, ModelInfo } from "@shared/types";

const run = promisify(execFile);

const executable = (p: string) => {
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};
// Windows finds a command by its PATHEXT extensions (claude.exe, npm's codex.cmd); elsewhere it's the bare name.
const EXTS = process.platform === "win32" ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";").filter(Boolean) : [""];
const which = (path: string | undefined, bin: string) =>
  (path ?? "")
    .split(delimiter)
    .flatMap((dir) => EXTS.map((ext) => join(dir, bin + ext)))
    .find((p) => isAbsolute(p) && executable(p)) ?? null;

/** [file, args, shell] to spawn `bin` with: a Windows batch file (npm's codex.cmd) only runs through cmd.exe, which
 *  gets each part quoted. */
// ponytail: plain quoting covers Replix's own arguments; a `%`, `^` or `!` in one (from a user's path) would need
// cross-spawn's cmd escaping.
export function spawnable(bin: string, args: string[]): [string, string[], boolean] {
  if (!/\.(cmd|bat)$/i.test(bin)) return [bin, args, false];
  const q = (a: string) => `"${a.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1")}"`;
  return [q(bin), args.map(q), true];
}

let envCache: Promise<NodeJS.ProcessEnv> | null = null;

/** process.env with the login shell's PATH merged in front (cached). Spawn the agents with this. */
export function shellEnv(): Promise<NodeJS.ProcessEnv> {
  return (envCache ??= loginPath().then((login) => {
    // The usual install dirs, for a login shell that doesn't list them.
    const extra = [join(homedir(), ".local", "bin"), join(homedir(), ".claude", "local"), "/usr/local/bin", "/opt/homebrew/bin"];
    const parts = [...(login ?? "").split(delimiter), ...(process.env.PATH ?? "").split(delimiter), ...extra];
    return { ...process.env, PATH: [...new Set(parts.filter(Boolean))].join(delimiter) };
  }));
}

/** PATH as the user's interactive login shell sets it (works for bash, zsh and fish). */
async function loginPath(): Promise<string | null> {
  const shell = process.env.SHELL || "/bin/sh";
  const mark = "__REPLIX_PATH__";
  // Electron as Node prints PATH between markers, so rc-file noise is ignored.
  const cmd = `'${process.execPath.replace(/'/g, "'\\''")}' -e 'process.stdout.write("${mark}" + process.env.PATH + "${mark}")'`;
  try {
    const { stdout } = await run(shell, ["-ilc", cmd], { timeout: 10_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, windowsHide: true });
    return stdout.split(mark)[1] ?? null;
  } catch (e) {
    const out = String((e as { stdout?: string }).stdout ?? "");
    return out.includes(mark) ? out.split(mark)[1] : null;
  }
}

/** "2.1.296 (Claude Code)", "codex-cli 0.162.1" → the version. */
const parseVersion = (out: string) => out.match(/\d+\.\d+\.\d+[\w.+-]*/)?.[0] ?? null;

async function version(path: string): Promise<string | null> {
  try {
    const [file, args, shell] = spawnable(path, ["--version"]);
    const { stdout } = await run(file, args, { timeout: 10_000, env: await shellEnv(), shell, windowsHide: true });
    return parseVersion(stdout);
  } catch {
    return null;
  }
}

type CatalogModel = { slug?: unknown; display_name?: unknown; description?: unknown; visibility?: unknown; priority?: unknown };

/** The models Codex's own picker lists (`codex debug models`: the catalog, refreshed for the account), by its
 *  priority. Undefined if it can't say (an older Codex, a changed format): agentModels has a list for that. */
async function codexModels(path: string): Promise<ModelInfo[] | undefined> {
  try {
    const [file, args, shell] = spawnable(path, ["debug", "models"]);
    // The catalog carries each model's instructions: ~25 KB a model.
    const { stdout } = await run(file, args, { timeout: 10_000, env: await shellEnv(), shell, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    const models = (JSON.parse(stdout) as { models: CatalogModel[] }).models
      .filter((m) => m.visibility === "list" && typeof m.slug === "string" && m.slug)
      .sort((a, b) => Number(a.priority ?? 0) - Number(b.priority ?? 0))
      .map((m) => ({ id: m.slug as string, agent: "codex" as const, label: String(m.display_name || m.slug), description: String(m.description ?? "") }));
    return models.length ? models : undefined;
  } catch {
    return undefined;
  }
}

type ListedModel = { value?: unknown; resolvedModel?: unknown; displayName?: unknown; description?: unknown };

/** Claude Code's answer to `initialize` → its models, in its order. "default" repeats one of the others, so it only
 *  counts when nothing else names its model; a `[1m]` variant is its plain model. */
export function parseClaudeModels(stdout: string): ModelInfo[] | undefined {
  const line = stdout.split("\n").find((l) => l.includes('"control_response"'));
  const listed = line ? (JSON.parse(line) as { response?: { response?: { models?: ListedModel[] } } }).response?.response?.models : undefined;
  if (!Array.isArray(listed)) return undefined;
  const models = new Map<string, ModelInfo>();
  for (const m of [...listed.filter((x) => x.value !== "default"), ...listed.filter((x) => x.value === "default")]) {
    const id = String(m.resolvedModel ?? m.value ?? "").replace(/\[.*\]$/, "");
    if (!/^claude-[A-Za-z0-9._-]{1,57}$/.test(id) || models.has(id)) continue; // jobs:start takes plain ids only
    const label = modelLabel(id);
    // "Opus 5.6 · For complex work…": the label already says the first part.
    const description = String(m.description ?? "");
    models.set(id, { id, agent: "claude", label: label === id ? String(m.displayName || id) : label, description: description.startsWith(`${label} · `) ? description.slice(label.length + 3) : description });
  }
  return models.size ? [...models.values()] : undefined;
}

/** The models Claude Code's own picker lists. It has no command for it: this is the Agent SDK's `initialize` request,
 *  which runs no prompt (stdin ends, it exits). Undefined if it can't say, like codexModels. */
async function claudeModels(path: string): Promise<ModelInfo[] | undefined> {
  try {
    // No settings, so none of the user's hooks run.
    const [file, args, shell] = spawnable(path, ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"]);
    const p = run(file, args, { timeout: 15_000, env: await shellEnv(), shell, maxBuffer: 16 * 1024 * 1024, windowsHide: true });
    p.child.stdin?.on("error", () => {}); // EPIPE when the CLI exits early
    p.child.stdin?.end(JSON.stringify({ type: "control_request", request_id: "models", request: { subtype: "initialize" } }) + "\n");
    return parseClaudeModels((await p).stdout);
  } catch {
    return undefined;
  }
}

const resolved: Partial<Record<Agent, Cli>> = {};

async function find(a: (typeof AGENTS)[number]): Promise<Cli | null> {
  // An explicit override (REPLIX_CLAUDE_BIN, REPLIX_CODEX_BIN) is the answer, working or not.
  const override = process.env[`REPLIX_${a.bin.toUpperCase()}_BIN`];
  const path = override ? resolve(override) : which((await shellEnv()).PATH, a.bin);
  const [v, models] = path ? await Promise.all([version(path), a.id === "codex" ? codexModels(path) : claudeModels(path)]) : [null];
  const cli = v && path ? { version: v, path, ...(models && { models }) } : null;
  resolved[a.id] = cli ?? undefined;
  return cli;
}

/** Looks for each agent's CLI (its override, else the PATH of shellEnv), in parallel, and asks for its
 *  version and its models. */
export async function detect(): Promise<Record<Agent, Cli | null>> {
  const found = await Promise.all(AGENTS.map(find));
  return Object.fromEntries(AGENTS.map((a, i) => [a.id, found[i]])) as Record<Agent, Cli | null>;
}

/** The agent's CLI from the last successful detect (looks for that one if needed). */
export const foundCli = async (agent: Agent): Promise<Cli | null> => resolved[agent] ?? (await find(agentOf(agent)));
/** Its absolute path. */
export const cliPath = async (agent: Agent): Promise<string | null> => (await foundCli(agent))?.path ?? null;
