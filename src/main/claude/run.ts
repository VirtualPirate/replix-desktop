// Runs Claude Code or Codex headlessly with isolated permissions. Every make job goes through here.
import { spawn } from "node:child_process";
import { trackGroup } from "../children";
import { appendFileSync, closeSync, constants, cpSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import type { Agent, Effort, Model } from "@shared/types";
import { agentLabel, agentOf } from "@shared/options";
import { cliPath, shellEnv } from "../cli";

/** An error whose message can be shown in the chat as is. */
export class JobError extends Error {}
/** What signal.throwIfAborted() / signal.reason throw: a DOMException named AbortError. */
export const isAbort = (e: unknown) => (e as Error)?.name === "AbortError";

const noCli = (agent: Agent) => `${agentLabel(agent)} isn't installed. Install it in Settings, then try again.`;

export type RunOptions = {
  prompt: string;
  model: Model;
  effort: Effort;
  cwd: string;
  /** Raw stream + stderr go here (overwritten). */
  logFile: string;
  signal?: AbortSignal;
  /** The user's repo: readable, never writable. */
  folder: string;
  /** Bash command prefixes allowed besides `ls` and `wc`. */
  bash: string[];
};

/* ---------------- the skill ---------------- */

/** Fresh copy of the bundled skill into <projectDir>/.claude/skills (app updates win), the only one there. */
export function installSkill(skillSrc: string, projectDir: string, agent: Agent = "claude") {
  const dest = join(projectDir, agent === "claude" ? ".claude" : ".agents", "skills", basename(skillSrc));
  rmSync(dirname(dest), { recursive: true, force: true });
  // Claude can write in this folder; settings it left behind must not loosen the next job's permissions.
  for (const f of ["settings.json", "settings.local.json"]) rmSync(join(projectDir, ".claude", f), { force: true });
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(skillSrc, dest, { recursive: true });
  if (agent === "codex") {
    const file = join(dest, "SKILL.md");
    const text = readFileSync(file, "utf8").replace(/- Bash runs only[\s\S]*?(?=- Nobody answers questions)/, "- Use shell commands to read the source and apply_patch to edit output. Run the three `tools` commands to validate. The workspace sandbox limits writes to this version; the source repo and previous versions are read-only.\n");
    writeFileSync(file, text);
  }
  return dest;
}

/* ---------------- args ---------------- */

function buildArgs(o: RunOptions): string[] {
  // Prompt goes through stdin (no argv length limits). User settings, plugins and MCP servers
  // are left out so the user's own hooks/plugins can't change how Replix's jobs behave.
  // `o.model` and `o.effort` were checked against MODELS and EFFORTS in jobs:start; REPLIX_MODEL overrides the model for tests.
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--setting-sources", "project,local", "--strict-mcp-config", "--permission-prompts", "none",
    "--model", process.env.REPLIX_MODEL || o.model, "--effort", o.effort];
  // Read anywhere; write only inside cwd. `//` = absolute path in permission rules.
  // Bash is limited to exact command prefixes (no bare `node`, no `cp`): a prompt injection in the
  // user's repo must not get arbitrary code execution or a way to overwrite the user's files.
  const folder = "//" + o.folder.replace(/^\/+/, "").replace(/\/+$/, "");
  const allow = ["Read", "Glob", "Grep", "Write", "Edit", "Task", "Agent", "TodoWrite", ...["ls", "wc", ...o.bash].map((c) => `Bash(${c} *)`)];
  const deny = ["Write", "Edit", "MultiEdit", "NotebookEdit"].map((t) => `${t}(${folder}/**)`);
  args.push("--permission-mode", "acceptEdits", "--add-dir", o.folder, "--allowedTools", allow.join(","),
    "--settings", JSON.stringify({ permissions: { deny } }));
  return args;
}

/* ---------------- run ---------------- */

/** Only the version is writable, even if the source repository lives under /tmp. */
export function codexArgs(o: RunOptions): string[] {
  const cwd = realpathSync(o.cwd);
  const repo = realpathSync(o.folder);
  const inside = (a: string, b: string) => { const rel = relative(a, b); return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel); };
  if (inside(cwd, repo) || inside(repo, cwd)) throw new JobError("The project folder overlaps this version's output folder. Choose another source folder.");
  return ["exec", "--json", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "--color", "never",
    "--sandbox", "workspace-write", "--model", process.env.REPLIX_CODEX_MODEL || o.model,
    "-c", `model_reasoning_effort=${JSON.stringify(o.effort)}`, "-c", 'approval_policy="never"',
    "-c", "sandbox_workspace_write.exclude_slash_tmp=true", "-c", "sandbox_workspace_write.exclude_tmpdir_env_var=true",
    "-c", "sandbox_workspace_write.network_access=false", "-"];
}

type Msg = { type: string; subtype?: string; parent_tool_use_id?: string | null; error?: string; [k: string]: unknown };

export async function runAgent(o: RunOptions): Promise<void> {
  o.signal?.throwIfAborted();
  const agent = agentOf(o.model);
  const bin = await cliPath(agent);
  if (!bin) throw new JobError(noCli(agent));
  const env = await shellEnv();
  const args = agent === "codex" ? codexArgs(o) : buildArgs(o);
  mkdirSync(dirname(o.logFile), { recursive: true });
  const logFd = openSync(o.logFile, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
  try { writeFileSync(logFd, `# ${bin} ${args.map((a) => (a.length > 200 ? a.slice(0, 200) + "…" : a)).join(" ")}\n# cwd ${o.cwd}\n`); } finally { closeSync(logFd); }
  const log = (s: string) => {
    try {
      const fd = openSync(o.logFile, constants.O_APPEND | constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try { appendFileSync(fd, s); } finally { closeSync(fd); }
    } catch { /* disk full or replaced log: keep running */ }
  };

  const child = spawn(bin, args, {
    cwd: o.cwd,
    env: { ...env, BASH_DEFAULT_TIMEOUT_MS: "600000", BASH_MAX_TIMEOUT_MS: "1800000", CLAUDE_CODE_ENTRYPOINT: "replix" },
    stdio: ["pipe", "pipe", "pipe"],
    detached: true, // own process group: cancelling kills Bash/render children too
  });
  const untrack = trackGroup(child.pid);
  child.stdin.on("error", () => {}); // EPIPE when the CLI exits early; the exit code tells the story
  child.stdin.end(o.prompt);

  const kill = (sig: NodeJS.Signals) => {
    try {
      if (child.pid) process.kill(-child.pid, sig);
    } catch { /* already gone */ }
  };
  const onAbort = () => {
    kill("SIGTERM");
    setTimeout(() => kill("SIGKILL"), 3000).unref();
  };
  o.signal?.addEventListener("abort", onAbort, { once: true });
  if (o.signal?.aborted) onAbort();

  let result: Msg | null = null;
  let codexDone = false;
  let codexError = "";
  let apiError = "";
  let resetsAt = 0;
  let text = "";
  let stderr = "";
  let buf = "";
  const onLine = (line: string) => {
    if (!line.trim()) return;
    let m: Msg;
    try { m = JSON.parse(line); } catch { return; }
    if (agent === "codex") {
      if (m.type === "turn.completed") { codexDone = true; codexError = ""; }
      if (m.type === "turn.failed" || m.type === "error") {
        const error = m.error as unknown;
        codexError = typeof error === "string" ? error : String((error as { message?: string })?.message ?? m.message ?? "Codex couldn't finish");
      }
      return;
    }
    if (m.type === "assistant" && !m.parent_tool_use_id) {
      if (m.error) apiError = m.error;
      const content = (m.message as { content?: { type: string; text?: string }[] })?.content ?? [];
      const t = content.filter((c) => c.type === "text").map((c) => c.text).join("");
      if (t) text = t;
    } else if (m.type === "rate_limit_event") {
      const info = m.rate_limit_info as { status?: string; resetsAt?: number } | undefined;
      if (info?.status === "rejected" && info.resetsAt) resetsAt = info.resetsAt;
    } else if (m.type === "result") result = m; // background subagents can add later results; keep the last
  };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (d: string) => {
    log(d);
    buf += d;
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      onLine(buf.slice(0, i));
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
      reject(e.code === "ENOENT" ? new JobError(noCli(agent)) : e));
    child.on("close", (c) => (untrack(), resolve(c)));
  }).finally(() => o.signal?.removeEventListener("abort", onAbort));
  if (buf) onLine(buf);
  o.signal?.throwIfAborted();

  if (agent === "codex") {
    if (!codexDone || codexError || code !== 0) throw new JobError(codexFriendly(codexError, stderr, code));
    return;
  }

  const r = result as (Msg & { is_error?: boolean; result?: string }) | null;
  if (!r || r.is_error || r.subtype !== "success" || apiError) throw new JobError(friendly(r?.subtype, apiError || (resetsAt ? "rate_limit" : ""), String(r?.result ?? text ?? ""), stderr, code, resetsAt));
}

export function codexFriendly(error: string, stderr: string, code: number | null): string {
  const all = `${error} ${stderr}`;
  if (/authentication|not (?:logged|signed) in|unauthorized|401|invalid (?:api key|token)|refresh.?token/i.test(all)) return "Codex isn't signed in. Run `codex login` in a terminal, then try again.";
  if (/rate.?limit|usage limit|limit reached|quota|429/i.test(all)) return "Codex reached your usage limit. Wait until it resets, then try again.";
  if (/billing|credit balance/i.test(all)) return "Codex couldn't run because of a billing problem on your account. Check it in a terminal with `codex`, then try again.";
  if (/unexpected argument.*--(?:ignore|ephemeral)|unknown (?:option|flag)/i.test(all)) return "Your Codex CLI needs an update. Run `npm install -g @openai/codex`, then try again.";
  const last = (error || stderr).trim().split("\n").pop()?.slice(0, 200);
  return `Codex couldn't finish${code ? " (exit code " + code + ")" : ""}${last ? ": " + last : ""}. Try again.`;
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
