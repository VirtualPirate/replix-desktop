// npx esbuild src/main/claude/run.check.ts --bundle --platform=node --tsconfig=tsconfig.node.json --outfile=out/check/run.check.js && node out/check/run.check.js
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { codexArgs, codexFriendly, installSkill, runAgent, type RunOptions } from "./run";
import { detect } from "../cli";
import { checkRequest, publish, readRegular, validationBridge } from "./validation";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";

async function main() {
  const root = mkdtempSync(join(tmpdir(), "replix-run-"));
  const cwd = join(root, "version");
  const folder = join(root, "repo");
  mkdirSync(cwd); mkdirSync(folder);
  const bin = join(root, "codex.mjs");
  writeFileSync(bin, `#!/usr/bin/env node
if (process.argv.includes('--version')) { console.log('codex-cli 0.162.1'); process.exit(0); }
for await (const _ of process.stdin) {}
const { readFileSync } = await import('node:fs');
const mode = readFileSync('mode', 'utf8');
if (mode === 'hang') { console.log(JSON.stringify({type:'thread.started'})); setInterval(() => {}, 1000); }
else {
  if (mode === 'auth') console.log(JSON.stringify({type:'turn.failed', error:{message:'401 unauthorized'}}));
  else if (mode === 'truncated') console.log(JSON.stringify({type:'thread.started'}));
  else {
    if (mode === 'retry') console.log(JSON.stringify({type:'error', message:'Reconnecting...'}));
    process.stdout.write(JSON.stringify({type:'turn.completed'}));
  }
  process.exitCode = mode === 'exit' || mode === 'auth' ? 1 : 0;
}
`, { mode: 0o755 });
  process.env.REPLIX_CODEX_BIN = bin;
  try {
    assert.equal((await detect("codex"))?.version, "0.162.1");
    const o: RunOptions = { agent: "codex", cwd, folder, model: "gpt-6-astra", effort: "max", prompt: "test", bash: [], logFile: join(cwd, "codex.log") };
    const args = codexArgs(o);
    assert.equal(args[0], "exec");
    for (const value of ['model_reasoning_effort="max"', 'approval_policy="never"', "workspace-write", "sandbox_workspace_write.exclude_slash_tmp=true", "sandbox_workspace_write.exclude_tmpdir_env_var=true", "--ignore-user-config", "--ignore-rules"]) assert.ok(args.includes(value), value);
    assert.ok(!args.includes("--add-dir"));
    assert.ok(!args.some((a) => a.includes("bypass")));
    const nested = join(cwd, "..hidden"); mkdirSync(nested);
    assert.throws(() => codexArgs({ ...o, folder: nested }), /overlaps/);
    assert.throws(() => codexArgs({ ...o, folder: root }), /overlaps/);
    const link = join(root, "linked"); symlinkSync(cwd, link);
    assert.throws(() => codexArgs({ ...o, folder: link }), /overlaps/);
    for (const mode of ["success", "retry"]) { writeFileSync(join(cwd, "mode"), mode); await runAgent(o); }
    writeFileSync(join(cwd, "mode"), "auth");
    await assert.rejects(runAgent(o), /Codex isn't signed in.*codex login/);
    for (const mode of ["truncated", "exit"]) { writeFileSync(join(cwd, "mode"), mode); await assert.rejects(runAgent(o), /Codex couldn't finish/); }
    assert.match(codexFriendly("usage limit", "", 1), /Codex reached your usage limit/);
    const abort = new AbortController();
    writeFileSync(join(cwd, "mode"), "hang");
    const pending = runAgent({ ...o, signal: abort.signal });
    setTimeout(() => abort.abort(), 150);
    await assert.rejects(pending, { name: "AbortError" });
    const skill = installSkill(resolve("resources/skill/create-product-demo-video"), cwd, "codex");
    const text = readFileSync(join(skill, "SKILL.md"), "utf8");
    assert.ok(text.includes("apply_patch") && !text.includes("Bash runs only"));
    const protectedDir = join(root, "protected"); mkdirSync(protectedDir);
    const response = validationBridge(cwd, protectedDir, new AbortController().signal, async (request) => ({ operation: request.operation, times: request.times }));
    const call = (operation: string, times = "") => promisify(execFile)(process.execPath, [resolve("resources/skill/validate.mjs"), join(cwd, ".replix-check.json"), response.responseFile, operation, times]);
    try {
      const answers = await Promise.all([call("timeline"), call("frames", "1,2")]);
      assert.deepEqual(answers.map((r) => JSON.parse(r.stdout).operation), ["timeline", "frames"]);
      await assert.rejects(call("shell"), /Invalid validation request/);
      await assert.rejects(call("frames", "-1,999"), /Frames need/);
      assert.throws(() => checkRequest({ id: randomUUID(), operation: "timeline", path: folder }), /Unexpected/);
      const large = join(cwd, "large"); writeFileSync(large, "x".repeat(2049));
      assert.throws(() => readRegular(large, 2048), /too large/);
      if (process.platform !== "win32") {
        const fifo = join(cwd, "fifo"); execFileSync("mkfifo", [fifo]);
        assert.throws(() => readRegular(fifo, 2048), /not a regular file/);
        await assert.rejects(runAgent({ ...o, logFile: fifo }), /ENXIO/);
      }
      const source = join(folder, "untouched"); writeFileSync(source, "original");
      const symlink = join(cwd, "unsafe"); symlinkSync(source, symlink);
      assert.throws(() => readRegular(symlink, 8192));
      const rendered = join(protectedDir, "rendered"); writeFileSync(rendered, "rendered");
      publish(rendered, symlink);
      assert.equal(readFileSync(source, "utf8"), "original");
      assert.equal(readFileSync(symlink, "utf8"), "rendered");
    } finally { await response.stop(); }
    let started!: () => void;
    const running = new Promise<void>((r) => { started = r; });
    const cancelled = validationBridge(cwd, protectedDir, new AbortController().signal, async (_r, signal) => {
      started(); return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    });
    const id = randomUUID();
    writeFileSync(join(cwd, ".replix-check.json." + id), JSON.stringify({ id, operation: "timeline" }));
    await running; await cancelled.stop();
    assert.match(JSON.parse(readFileSync(cancelled.responseFile + "." + id, "utf8")).error, /aborted/i);
    console.log("agent runner: detection, sandbox args, skills, success, retry, auth, incomplete streams, exit and cancellation OK");
    console.log("validation bridge: parallel roundtrip, operations, bounds, extra paths, no-follow reads, symlink publication and cancellation OK");
  } finally { rmSync(root, { recursive: true, force: true }); }
}
void main().catch((e) => { console.error(e); process.exitCode = 1; });
