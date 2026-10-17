// Process groups of running children (Claude Code, Codex, the render CLI). Quitting kills them at once: a child
// that is still starting up can miss a SIGTERM, and the app is gone before any SIGKILL timer fires.
const groups = new Set<number>();

/** Registers a detached child's group; call the result when it has exited. */
export function trackGroup(pid: number | undefined): () => void {
  if (pid) groups.add(pid);
  return () => pid && groups.delete(pid);
}

export function killGroups(): void {
  for (const pid of groups) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }
}
