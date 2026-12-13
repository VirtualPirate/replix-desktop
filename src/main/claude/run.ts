// Runs the Claude Code CLI headlessly (`claude -p … --output-format stream-json`) with the
// skill's permissions and resolves when it finished successfully. Every make job with a Claude model goes
// through here (a Codex model: codex.ts, on the same spawnAgent), and every style job.
import { spawn } from "node:child_process";
import { killTree, trackGroup, treeSpawn } from "../children";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Effort, Model } from "@shared/types";
import { cliPath, shellEnv, spawnable } from "../cli";

/** An error whose message can be shown in the chat as is. */
export class JobError extends Error {}
/** What signal.throwIfAborted() / signal.reason throw: a DOMException named AbortError. */
export const isAbort = (e: unknown) => (e as Error)?.name === "AbortError";

const NO_CLI = "Claude Code isn't installed. Install it from claude.com/code, then try again.";

export type RunOptions = {
  prompt: string;
  model: Model;
  effort: Effort;
  cwd: string;
  /** Raw stream + stderr go here (overwritten). */
  logFile: string;
  signal?: AbortSignal;
  /** The user's repo: readable, never writable. None (a style job): no --add-dir, no deny rules. */
  folder?: string;
  /** Bash command prefixes allowed besides `ls` and `wc`. */
  bash: string[];
};

/* ---------------- the skill ---------------- */

/** Fresh copy of the bundled skill into <cwd>/<root>/skills (app updates win), the only one there. `cwd`: the
 *  agent's, the project dir (Claude Code) or v<N>/work (Codex).
 *  `root`: where the agent looks for project skills (Claude Code `.claude`, Codex `.agents`). */
export function installSkill(skillSrc: string, cwd: string, root = ".claude") {
  const dest = join(cwd, root, "skills", basename(skillSrc));
  rmSync(dirname(dest), { recursive: true, force: true });
  // The agent can write in this folder; what an earlier run left in .claude (settings, subagents, commands, rules)
  // or .codex must not change the next job. `skills` stays: another demo's job may be running its skill. Instruction
  // files (CLAUDE.md, AGENTS.md) are never loaded (CLAUDE_CODE_DISABLE_CLAUDE_MDS, project_doc_max_bytes=0).
  const claude = join(cwd, ".claude");
  const left = existsSync(claude) ? readdirSync(claude).filter((f) => f !== "skills").map((f) => join(claude, f)) : [];
  for (const f of [...left, join(cwd, ".codex")]) rmSync(f, { recursive: true, force: true });
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(skillSrc, dest, { recursive: true });
  return dest;
}

/* ---------------- args ---------------- */

function buildArgs(o: RunOptions): string[] {
  // Prompt goes through stdin (no argv length limits). User settings, plugins and MCP servers
  // are left out so the user's own hooks/plugins can't change how Replix's jobs behave.
  // `o.model` is one of CLAUDE_MODELS (modelAgent picked Claude Code), `o.effort` one of EFFORTS (jobs:start); REPLIX_MODEL overrides the model for tests.
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--setting-sources", "project,local", "--strict-mcp-config", "--permission-prompts", "none",
    "--model", process.env.REPLIX_MODEL || o.model, "--effort", o.effort];
  // Read anywhere; write only inside cwd (acceptEdits' rules). `//` = absolute path in permission rules.
  // Bash is limited to exact command prefixes (no bare `node`, no `cp`): a prompt injection in the
  // user's repo must not get arbitrary code execution or a way to overwrite the user's files.
  const allow = ["Read", "Glob", "Grep", "Write", "Edit", "Task", "Agent", "TodoWrite", ...["ls", "wc", ...o.bash].map((c) => `Bash(${c} *)`)];
  if (!o.folder) {
    args.push("--permission-mode", "acceptEdits", "--allowedTools", allow.join(","));
    return args;
  }
  // Claude Code matches a Windows path in POSIX form: C:\Users\me\repo → /c/Users/me/repo.
  const posix = process.platform === "win32" ? o.folder.replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`).replace(/\\/g, "/") : o.folder;
  const folder = "//" + posix.replace(/^\/+/, "").replace(/\/+$/, "");
  const deny = ["Write", "Edit", "MultiEdit", "NotebookEdit"].map((t) => `${t}(${folder}/**)`);
  args.push("--permission-mode", "acceptEdits", "--add-dir", o.folder, "--allowedTools", allow.join(","),
    "--settings", JSON.stringify({ permissions: { deny } }));
  return args;
}

/* ---------------- run ---------------- */

/** Spawns an agent's CLI in its own process group with the prompt on stdin; every stdout line goes to `onLine`,
 *  stdout and stderr to the log. Resolves with the exit code and the end of stderr once it has exited. */
export async function spawnAgent(
  o: RunOptions,
  bin: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  notInstalled: string,
  onLine: (m: Record<string, unknown>) => void,
): Promise<{ code: number | null; stderr: string }> {
  mkdirSync(dirname(o.logFile), { recursive: true });
  writeFileSync(o.logFile, `# ${bin} ${args.map((a) => (a.length > 200 ? a.slice(0, 200) + "…" : a)).join(" ")}\n# cwd ${o.cwd}\n`);
  const log = (s: string) => {
    try { appendFileSync(o.logFile, s); } catch { /* disk full: keep running */ }
  };

  const [file, argv, shell] = spawnable(bin, args);
  const child = spawn(file, argv, {
    cwd: o.cwd,
    env,
    shell,
    stdio: ["pipe", "pipe", "pipe"],
    ...treeSpawn, // cancelling kills Bash/render children too
  });
  const untrack = trackGroup(child.pid);
  child.stdin.on("error", () => {}); // EPIPE when the CLI exits early; the exit code tells the story
  child.stdin.end(o.prompt);

  const kill = (sig: NodeJS.Signals) => child.pid && killTree(child.pid, sig);
  const onAbort = () => {
    kill("SIGTERM");
    setTimeout(() => kill("SIGKILL"), 3000).unref();
  };
  o.signal?.addEventListener("abort", onAbort, { once: true });

  let stderr = "";
  let buf = "";
  const line = (l: string) => {
    if (!l.trim()) return;
    let m: Record<string, unknown>;
    try { m = JSON.parse(l); } catch { return; }
    onLine(m);
  };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (d: string) => {
    log(d);
    buf += d;
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      line(buf.slice(0, i));
      buf = buf.slice(i + 1);
    }
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (d: string) => {
    log(`# stderr: ${d}`);
    stderr = (stderr + d).slice(-4000);
  });

  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", (e: NodeJS.ErrnoException) =>
      reject(e.code === "ENOENT" ? new JobError(notInstalled) : e));
    child.on("close", (c) => (untrack(), resolve(c)));
  }).finally(() => o.signal?.removeEventListener("abort", onAbort));
  if (buf) line(buf);
  o.signal?.throwIfAborted();
  return { code, stderr };
}

type Msg = { type: string; subtype?: string; parent_tool_use_id?: string | null; error?: string; [k: string]: unknown };

export async function runClaude(o: RunOptions): Promise<void> {
  o.signal?.throwIfAborted();
  const bin = await cliPath("claude");
  if (!bin) throw new JobError(NO_CLI);
  const env = await shellEnv();
  let result: Msg | null = null;
  let apiError = "";
  let resetsAt = 0;
  let text = "";
  const { code, stderr } = await spawnAgent(o, bin, buildArgs(o), { ...env, BASH_DEFAULT_TIMEOUT_MS: "600000", BASH_MAX_TIMEOUT_MS: "1800000", CLAUDE_CODE_ENTRYPOINT: "replix", CLAUDE_CODE_DISABLE_CLAUDE_MDS: "1" }, NO_CLI, (line) => {
    const m = line as Msg;
    if (m.type === "assistant" && !m.parent_tool_use_id) {
      if (m.error) apiError = m.error;
      const content = (m.message as { content?: { type: string; text?: string }[] })?.content ?? [];
      const t = content.filter((c) => c.type === "text").map((c) => c.text).join("");
      if (t) text = t;
    } else if (m.type === "rate_limit_event") {
      const info = m.rate_limit_info as { status?: string; resetsAt?: number } | undefined;
      if (info?.status === "rejected" && info.resetsAt) resetsAt = info.resetsAt;
    } else if (m.type === "result") result = m; // background subagents can add later results; keep the last
  });

  const r = result as (Msg & { is_error?: boolean; result?: string }) | null;
  if (!r || r.is_error || r.subtype !== "success" || apiError) throw new JobError(friendly(r?.subtype, apiError || (resetsAt ? "rate_limit" : ""), String(r?.result ?? text ?? ""), stderr, code, resetsAt));
}

/** Human-readable message for a failed run. */
function friendly(subtype: string | undefined, apiError: string, text: string, stderr: string, code: number | null, resetsAt = 0): string {
  // Long result text is Claude's own prose (it may talk about a product's /login page): only short texts are CLI errors.
  const all = `${apiError} ${text.length < 300 ? text : ""} ${stderr}`;
  if (/authentication|not logged in|please run \/login|invalid api key|oauth token/i.test(all))
    return "Claude Code isn't signed in. Run `claude` in a terminal to sign in, then try again.";
  if (/rate.?limit|usage limit|limit reached|hit your limit/i.test(all)) {
    const at = resetsAt ? new Date(resetsAt * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    return `Claude Code reached your usage limit. ${at ? `It resets at ${at}; try again then.` : "Wait until it resets, then try again."}`;
  }
  if (/billing|credit balance/i.test(all)) return "Claude Code couldn't run because of a billing problem on your account. Check it in a terminal with `claude`, then try again.";
  if (/overloaded|529/i.test(all)) return "Claude is busy right now. Try again in a minute.";
  if (subtype === "error_max_turns") return "Claude Code ran out of steps before it finished. Try again.";
  const last = (text || stderr).trim().split("\n").pop()?.slice(0, 200);
  if (code && code !== 0) return `Claude Code stopped unexpectedly (exit code ${code})${last ? `: ${last}` : ""}. Try again.`;
  return `Claude Code couldn't finish${last ? `: ${last}` : ""}. Try again.`;
}
