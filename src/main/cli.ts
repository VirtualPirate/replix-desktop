// Finds the Claude Code CLI. GUI-launched apps get a short PATH, so the user's
// login shell is asked for its PATH too (shellEnv, also used to spawn Claude).
import { execFile } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { Cli } from "@shared/types";

const run = promisify(execFile);

const executable = (p: string) => {
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};
const which = (path: string | undefined) =>
  (path ?? "")
    .split(delimiter)
    .map((dir) => join(dir, "claude"))
    .find((p) => isAbsolute(p) && executable(p)) ?? null;

let envCache: Promise<NodeJS.ProcessEnv> | null = null;

/** process.env with the login shell's PATH merged in front (cached). Spawn Claude Code with this. */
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
    const { stdout } = await run(shell, ["-ilc", cmd], { timeout: 10_000, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } });
    return stdout.split(mark)[1] ?? null;
  } catch (e) {
    const out = String((e as { stdout?: string }).stdout ?? "");
    return out.includes(mark) ? out.split(mark)[1] : null;
  }
}

/** "2.1.296 (Claude Code)" → "2.1.296". */
const parseVersion = (out: string) => out.match(/\d+\.\d+\.\d+[\w.+-]*/)?.[0] ?? null;

async function version(path: string): Promise<string | null> {
  try {
    const { stdout } = await run(path, ["--version"], { timeout: 10_000, env: await shellEnv() });
    return parseVersion(stdout);
  } catch {
    return null;
  }
}

let resolved: string | null = null;

/** Looks for `claude` (REPLIX_CLAUDE_BIN, else the PATH of shellEnv) and runs `--version`. */
export async function detect(): Promise<Cli | null> {
  // An explicit override is the answer, working or not.
  const path = process.env.REPLIX_CLAUDE_BIN ? resolve(process.env.REPLIX_CLAUDE_BIN) : which((await shellEnv()).PATH);
  const v = path ? await version(path) : null;
  resolved = v ? path : null;
  return v && path ? { version: v, path } : null;
}

/** Absolute path of `claude` from the last successful detect (detects if needed). */
export async function claudePath(): Promise<string | null> {
  return resolved ?? (await detect())?.path ?? null;
}
