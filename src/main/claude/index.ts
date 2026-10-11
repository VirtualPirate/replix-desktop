// OWNER: Claude runner agent. The job manager: runs Claude Code / render jobs, emits JobEvents.
import type { JobKind } from "@shared/types";
import type { JobEvent, JobInfo, JobInputs } from "@shared/ipc";

export type Emit = (e: JobEvent) => void;

export function startJob<K extends JobKind>(kind: K, input: JobInputs[K], emit: Emit): { jobId: string } {
  void kind; void input; void emit;
  throw new Error("jobs not implemented yet");
}
export function cancelJob(jobId: string): void {
  void jobId;
}
export function listJobs(): JobInfo[] {
  return [];
}
/** Kill every running job (app quit). */
export function cancelAll(): void {}
