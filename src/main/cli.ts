// Finds the Claude Code CLI. GUI-launched apps get a short PATH, so the user's
// login shell is asked for its PATH too (shellEnv, also used to spawn Claude).
import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Cli } from "@shared/types";

const run = promisify(execFile);
const isWin = process.platform === "win32";
const EXE = isWin ? ["claude.exe", "claude.cmd", "claude"] : ["claude"];

const executable = (p: string) => {
  try {
    accessSync(p, isWin ? constants.F_OK : constants.X_OK);
    return true;
  } catch {
    return false;
  }
};
const which = (path: string | undefined) => {
  for (const dir of (path ?? "").split(delimiter).filter(Boolean)) {
    for (const name of EXE) if (executable(join(dir, name))) return join(dir, name);
  }
  return null;
};

let envCache: Promise<NodeJS.ProcessEnv> | null = null;

/** process.env with the login shell's PATH merged in front (cached). Spawn Claude Code with this. */
export function shellEnv(): Promise<NodeJS.ProcessEnv> {
  return (envCache ??= loginPath().then((login) => {
    const extra = [join(homedir(), ".local", "bin"), join(homedir(), ".claude", "local"), "/usr/local/bin", "/opt/homebrew/bin"];
    const parts = [...(login ?? "").split(delimiter), ...(process.env.PATH ?? "").split(delimiter), ...(isWin ? [] : extra)];
    return { ...process.env, PATH: [...new Set(parts.filter(Boolean))].join(delimiter) };
  }));
}

/** PATH as the user's interactive login shell sets it (works for bash, zsh and fish). */
async function loginPath(): Promise<string | null> {
  if (isWin) return null;
  const shell = process.env.SHELL || "/bin/sh";
  const mark = "__REPLIX_PATH__";
  // Electron as Node prints PATH between markers, so rc-file noise is ignored.
  const cmd = `'${process.execPath.replace(/'/g, "'\\''")}' -e 'process.stdout.write("${mark}" + process.env.PATH + "${mark}")'`;
  try {
    const { stdout } = await run(shell, ["-ilc", cmd], { timeout: 10_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } });
    return stdout.split(mark)[1] ?? null;
  } catch (e) {
    const out = String((e as { stdout?: string }).stdout ?? "");
    return out.includes(mark) ? out.split(mark)[1] : null;
  }
}

/** "2.1.296 (Claude Code)" → "2.1.296". */
export const parseVersion = (out: string) => out.match(/\d+\.\d+\.\d+[\w.+-]*/)?.[0] ?? null;

async function version(path: string): Promise<string | null> {
  try {
    const { stdout } = await run(path, ["--version"], { timeout: 10_000, env: await shellEnv(), shell: isWin && /\.cmd$/i.test(path) });
    return parseVersion(stdout);
  } catch {
    return null;
  }
}

async function npmBin(): Promise<string | null> {
  try {
    const { stdout } = await run(isWin ? "npm.cmd" : "npm", ["config", "get", "prefix"], { timeout: 10_000, env: await shellEnv(), shell: isWin });
    const prefix = stdout.trim();
    return prefix ? (isWin ? prefix : join(prefix, "bin")) : null;
  } catch {
    return null;
  }
}

let resolved: string | null = null;

/** Looks for `claude` (REPLIX_CLAUDE_BIN, PATH, login shell PATH, usual install dirs) and runs `--version`. */
export async function detect(): Promise<Cli | null> {
  resolved = null;
  const found = async (path: string | null): Promise<Cli | null> => {
    const v = path ? await version(path) : null;
    return v && path ? { version: v, path: (resolved = path) } : null;
  };
  // An explicit override is the answer, working or not.
  if (process.env.REPLIX_CLAUDE_BIN) return found(resolve(process.env.REPLIX_CLAUDE_BIN));
  const home = homedir();
  const dirs = [join(home, ".local", "bin"), join(home, ".claude", "local"), "/usr/local/bin", "/opt/homebrew/bin"];
  const candidates = [which(process.env.PATH), which((await shellEnv()).PATH), ...dirs.map(which)];
  for (const c of new Set(candidates)) {
    const cli = c && isAbsolute(c) ? await found(c) : null;
    if (cli) return cli;
  }
  const npm = which((await npmBin()) ?? undefined);
  return npm && !candidates.includes(npm) ? found(npm) : null;
}

/** Absolute path of `claude` from the last successful detect (detects if needed). */
export async function claudePath(): Promise<string | null> {
  return resolved ?? (await detect())?.path ?? null;
}
