// Runs the Claude Code CLI headlessly (`claude -p … --output-format stream-json`)
// and turns its stream into callbacks + a result. Every job goes through here.
import { spawn } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { claudePath, shellEnv } from "../cli";

/** An error whose message can be shown in the chat as is. */
export class JobError extends Error {}
export const isAbort = (e: unknown) => (e as Error)?.name === "AbortError";
const abortError = () => Object.assign(new Error("cancelled"), { name: "AbortError" });

export type RunOptions = {
  prompt: string;
  cwd: string;
  /** Raw stream + stderr go here (overwritten). */
  logFile: string;
  signal?: AbortSignal;
  /** Stream text deltas (`--include-partial-messages`). */
  onText?: (delta: string) => void;
  /** The CLI started and reported its session (system/init). */
  onInit?: () => void;
  jsonSchema?: object;
  /** Replaces Claude Code's coding-agent system prompt (prompt jobs). */
  systemPrompt?: string;
  effort?: "low" | "medium" | "high";
  /** Skill jobs: tools + permissions. Without it the run has no tools at all. */
  skill?: { folder: string; bash: string[] };
};

export type RunResult = { text: string; structured: unknown; costUsd: number; durationMs: number };

/* ---------------- environment ---------------- */

export { shellEnv };

/** The `claude` executable: REPLIX_CLAUDE_BIN, else what `cli.detect` found. */
export async function claudeBin(): Promise<string> {
  const bin = process.env.REPLIX_CLAUDE_BIN || (await claudePath());
  if (!bin) throw new JobError("Claude Code isn't installed. Install it from claude.com/code, then try again.");
  return bin;
}

/* ---------------- the skill ---------------- */

/** Fresh copy of the bundled skill into <projectDir>/.claude/skills (app updates win). */
export function installSkill(skillSrc: string, projectDir: string) {
  const dest = join(projectDir, ".claude", "skills", "replix-demo-video");
  rmSync(dest, { recursive: true, force: true });
  // Claude can write in this folder; settings it left behind must not loosen the next job's permissions.
  for (const f of ["settings.json", "settings.local.json"]) rmSync(join(projectDir, ".claude", f), { force: true });
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(skillSrc, dest, { recursive: true });
  return dest;
}

/* ---------------- args ---------------- */

export function buildArgs(o: RunOptions): string[] {
  // Prompt goes through stdin (no argv length limits). User settings, plugins and MCP servers
  // are left out so the user's own hooks/plugins can't change how Replix's jobs behave.
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
    "--setting-sources", "project,local", "--strict-mcp-config", "--permission-prompts", "none"];
  if (o.onText) args.push("--include-partial-messages");
  if (process.env.REPLIX_MODEL) args.push("--model", process.env.REPLIX_MODEL);
  if (process.env.REPLIX_MAX_BUDGET_USD) args.push("--max-budget-usd", process.env.REPLIX_MAX_BUDGET_USD);
  if (o.effort) args.push("--effort", o.effort);
  if (o.systemPrompt) args.push("--system-prompt", o.systemPrompt);
  if (o.jsonSchema) args.push("--json-schema", JSON.stringify(o.jsonSchema));
  if (!o.skill) {
    args.push("--tools", "");
    return args;
  }
  // Read anywhere in the project folder; write only inside cwd. `//` = absolute path in permission rules.
  // Bash is limited to exact command prefixes (no bare `node`, no `cp`): a prompt injection in the
  // analysed repo must not get arbitrary code execution or a way to overwrite the user's files.
  const folder = "//" + o.skill.folder.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
  const allow = ["Read", "Glob", "Grep", "Write", "Edit", "Task", "Agent", "TodoWrite",
    ...["mkdir", "ls", "wc", "ffmpeg", "ffprobe", ...o.skill.bash].map((c) => `Bash(${c} *)`)];
  const deny = ["Write", "Edit", "MultiEdit", "NotebookEdit"].map((t) => `${t}(${folder}/**)`);
  args.push("--permission-mode", "acceptEdits", "--add-dir", o.skill.folder, "--allowedTools", allow.join(","),
    "--settings", JSON.stringify({ permissions: { deny } }));
  return args;
}

/* ---------------- run ---------------- */

type Msg = { type: string; subtype?: string; parent_tool_use_id?: string | null; error?: string; [k: string]: unknown };

export async function runClaude(o: RunOptions): Promise<RunResult> {
  if (o.signal?.aborted) throw abortError();
  const bin = await claudeBin();
  const env = await shellEnv();
  const args = buildArgs(o);
  mkdirSync(dirname(o.logFile), { recursive: true });
  writeFileSync(o.logFile, `# ${bin} ${args.map((a) => (a.length > 200 ? a.slice(0, 200) + "…" : a)).join(" ")}\n# cwd ${o.cwd}\n`);
  const log = (s: string) => {
    try { appendFileSync(o.logFile, s); } catch { /* disk full: keep running */ }
  };

  const script = /\.(m?js|cjs)$/.test(bin);
  const child = spawn(script ? "node" : bin, script ? [bin, ...args] : args, {
    cwd: o.cwd,
    env: { ...env, BASH_DEFAULT_TIMEOUT_MS: "600000", BASH_MAX_TIMEOUT_MS: "1800000", CLAUDE_CODE_ENTRYPOINT: "replix" },
    stdio: ["pipe", "pipe", "pipe"],
    detached: process.platform !== "win32", // own process group: cancelling kills Bash/render children too
  });
  child.stdin.on("error", () => {}); // EPIPE when the CLI exits early; the exit code tells the story
  child.stdin.end(o.prompt);

  const kill = (sig: NodeJS.Signals) => {
    try {
      if (child.pid && process.platform !== "win32") process.kill(-child.pid, sig);
      else child.kill(sig);
    } catch { /* already gone */ }
  };
  let aborted = false;
  const onAbort = () => {
    aborted = true;
    kill("SIGTERM");
    setTimeout(() => kill("SIGKILL"), 3000).unref();
  };
  o.signal?.addEventListener("abort", onAbort, { once: true });

  let result: Msg | null = null;
  let apiError = "";
  let resetsAt = 0;
  let text = "";
  let inited = false;
  let stderr = "";
  let buf = "";
  const onLine = (line: string) => {
    if (!line.trim()) return;
    let m: Msg;
    try { m = JSON.parse(line); } catch { return; }
    const top = !m.parent_tool_use_id;
    if (m.type === "system" && m.subtype === "init" && !inited) {
      inited = true;
      o.onInit?.();
    } else if (m.type === "stream_event" && top && o.onText) {
      const ev = m.event as { type?: string; delta?: { type?: string; text?: string } };
      if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) o.onText(ev.delta.text);
    } else if (m.type === "assistant" && top) {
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
      reject(e.code === "ENOENT" ? new JobError("Claude Code isn't installed. Install it from claude.com/code, then try again.") : e));
    child.on("close", (c) => resolve(c));
  }).finally(() => o.signal?.removeEventListener("abort", onAbort));
  if (buf) onLine(buf);
  if (aborted) throw abortError();

  const r = result as (Msg & { is_error?: boolean; result?: string; total_cost_usd?: number; duration_ms?: number; structured_output?: unknown }) | null;
  if (!r || r.is_error || r.subtype !== "success" || apiError) throw new JobError(friendly(r?.subtype, apiError || (resetsAt ? "rate_limit" : ""), String(r?.result ?? text ?? ""), stderr, code, resetsAt));
  return { text: typeof r.result === "string" ? r.result : text, structured: r.structured_output, costUsd: r.total_cost_usd ?? 0, durationMs: r.duration_ms ?? 0 };
}

/** Human-readable message for a failed run. */
export function friendly(subtype: string | undefined, apiError: string, text: string, stderr: string, code: number | null, resetsAt = 0): string {
  // Long result text is Claude's own prose (it may talk about a product's /login page): only short texts are CLI errors.
  const all = `${apiError} ${text.length < 300 ? text : ""} ${stderr}`;
  if (/authentication|not logged in|please run \/login|invalid api key|oauth token/i.test(all))
    return "Claude Code isn't signed in. Run `claude` in a terminal to sign in, then try again.";
  if (subtype === "error_max_budget_usd") return "This job reached its spending limit before it finished. Try again with a higher limit.";
  if (/rate.?limit|usage limit|limit reached|hit your limit/i.test(all)) {
    const at = resetsAt ? new Date(resetsAt * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    return `Claude Code reached your usage limit. ${at ? `It resets at ${at}; try again then.` : "Wait until it resets, then try again."}`;
  }
  if (/billing|credit balance/i.test(all)) return "Claude Code couldn't run because of a billing problem on your account. Check it in a terminal with `claude`, then try again.";
  if (/overloaded|529/i.test(all)) return "Claude is busy right now. Try again in a minute.";
  if (subtype === "error_max_structured_output_retries") return "Claude Code couldn't produce a valid result. Try again.";
  if (subtype === "error_max_turns") return "Claude Code ran out of steps before it finished. Try again.";
  const last = (text || stderr).trim().split("\n").pop()?.slice(0, 200);
  if (code && code !== 0) return `Claude Code stopped unexpectedly (exit code ${code})${last ? `: ${last}` : ""}. Try again.`;
  return `Claude Code couldn't finish${last ? `: ${last}` : ""}. Try again.`;
}
