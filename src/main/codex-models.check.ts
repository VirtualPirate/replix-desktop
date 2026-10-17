import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseModels, queryCodexModels } from "./codex-models";

async function main() {
  const root = mkdtempSync(join(tmpdir(), "replix-models-"));
  const pidFile = join(root, "pid");
  const env = { ...process.env, REPLIX_FAKE_CATALOG_PID: pidFile };
  const bin = resolve("e2e/fake-codex.mjs");
  const stopped = async () => {
    await new Promise((r) => setTimeout(r, 100));
    const pid = Number(readFileSync(pidFile, "utf8"));
    assert.throws(() => process.kill(pid, 0), /ESRCH/, "catalog process was cleaned up");
  };
  try {
    const models = await queryCodexModels(bin, env);
    assert.equal(models.length, 5, "all three pages are collected");
    const chosen = models.find((m) => m.isDefault)!;
    assert.equal(chosen.id, "studio-model-2026", "exec model, not catalog id");
    assert.equal(chosen.label, "Studio Preview");
    assert.equal(chosen.defaultEffort, "low");
    assert.deepEqual(chosen.efforts.map((e) => e.id), ["low", "high", "ultra"]);
    assert.ok(!models.find((m) => m.id === "gpt-5.6-luna")!.efforts.some((e) => e.id === "ultra"));
    await stopped();
    for (const mode of ["malformed", "empty", "error", "exit", "cycle", "hang"]) {
      await assert.rejects(queryCodexModels(bin, { ...env, REPLIX_FAKE_CATALOG_MODE: mode }, 700));
      await stopped();
    }
    for (const raw of [null, {}, [null], [{ hidden: false }], [{ model: "x", displayName: "X", description: "", supportedReasoningEfforts: [null] }]]) assert.throws(() => parseModels(raw));
    assert.deepEqual(parseModels([{ hidden: true }]), []);
    console.log("models: CLI pagination, executable IDs, defaults/efforts, malformed data, errors, timeout and process cleanup OK");
  } finally { rmSync(root, { recursive: true, force: true }); }
}
void main().catch((e) => { console.error(e); process.exitCode = 1; });
