// Process trees of running children (Claude Code, Codex, the render CLI). Quitting kills them at once: a child
// that is still starting up can miss a SIGTERM, and the app is gone before any SIGKILL timer fires.
import { spawnSync } from "node:child_process";

const groups = new Set<number>();

/** Spawn options for a child whose whole tree killTree must reach: its own process group, except on Windows, which
 *  has none (taskkill /T walks the tree) and where a detached child can't hide its console. */
export const treeSpawn = { detached: process.platform !== "win32", windowsHide: true } as const;

/** Kills `pid` and everything it started. Windows has no signals or process groups: taskkill /F, whatever `sig`. */
export function killTree(pid: number, sig: NodeJS.Signals): void {
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else process.kill(-pid, sig);
  } catch {
    /* already gone */
  }
}

/** Registers a child spawned with treeSpawn; call the result when it has exited. */
export function trackGroup(pid: number | undefined): () => void {
  if (pid) groups.add(pid);
  return () => pid && groups.delete(pid);
}

export function killGroups(): void {
  for (const pid of groups) killTree(pid, "SIGKILL");
}
