// OWNER: render engine agent. In-process API used by main (jobs, analysis snapshots).
import type { TargetBox, VideoFormat } from "@shared/types";
import type { RenderResult } from "@shared/ipc";

/** Snapshots a 1280×720 view to PNG (@2x) and measures its [data-target] elements. */
export async function snapshotView(html: string, png: string, targetsJson: string): Promise<TargetBox[]> {
  void html; void png; void targetsJson;
  throw new Error("snapshotView not implemented yet");
}

export type RenderOptions = {
  film: string;
  format?: VideoFormat;
  out?: string;
  thumb?: string;
  progress?: string;
  signal?: AbortSignal;
};

/** Renders film.json to an mp4 (+ thumbnail). */
export async function renderFilm(opts: RenderOptions): Promise<RenderResult> {
  void opts;
  throw new Error("renderFilm not implemented yet");
}

/** The shell command line Claude uses to run the render CLI (goes into job.json `tools.render`). */
export function renderCommand(): string {
  throw new Error("renderCommand not implemented yet");
}
