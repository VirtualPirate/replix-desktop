// Finds the agents' CLIs (Claude Code, Codex). GUI-launched apps get a short PATH, so the user's
// login shell is asked for its PATH too (shellEnv, also used to spawn the agents).
import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { AGENTS, agentOf } from "@shared/options";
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

const resolved: Partial<Record<Agent, string>> = {};

async function find(a: (typeof AGENTS)[number]): Promise<Cli | null> {
  // An explicit override (REPLIX_CLAUDE_BIN, REPLIX_CODEX_BIN) is the answer, working or not.
  const override = process.env[`REPLIX_${a.bin.toUpperCase()}_BIN`];
  const path = override ? resolve(override) : which((await shellEnv()).PATH, a.bin);
  const [v, models] = path ? await Promise.all([version(path), a.id === "codex" ? codexModels(path) : undefined]) : [null];
  resolved[a.id] = (v && path) || undefined;
  return v && path ? { version: v, path, ...(models && { models }) } : null;
}

/** Looks for each agent's CLI (its override, else the PATH of shellEnv), in parallel, and runs `--version` (and
 *  Codex's `debug models`). */
export async function detect(): Promise<Record<Agent, Cli | null>> {
  const found = await Promise.all(AGENTS.map(find));
  return Object.fromEntries(AGENTS.map((a, i) => [a.id, found[i]])) as Record<Agent, Cli | null>;
}

/** Absolute path of the agent's CLI from the last successful detect (looks for that one if needed). */
export async function cliPath(agent: Agent): Promise<string | null> {
  return resolved[agent] ?? (await find(agentOf(agent)))?.path ?? null;
}
