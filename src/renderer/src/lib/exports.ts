// Files made from a version besides the mp4 itself: names, the subtitles and
// the transcript (generated from the narration), and display facts.
import { videoFileName } from "./store";
import type { Scene } from "@shared/types";

/** "acme-launch-teaser-v2" */
export const fileBase = (projectName: string, demoName: string, version: number | null) => videoFileName(projectName, demoName, version).replace(/\.mp4$/, "");

/** Every export is rendered at 1080p. */
export const RESOLUTION = "1080p";

/** Estimated size from the length, until the real one is known: "12.4 MB" for 32 seconds. */
export const fileSize = (seconds: number) => `${(seconds * 0.3875).toFixed(1)} MB`;

/** "12.4 MB" from a byte count. */
export const formatBytes = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${(bytes / 1e6).toFixed(1)} MB`);

const stamp = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

/** SubRip subtitles: one cue per scene, timed to the scene. */
export function toSrt(scenes: Pick<Scene, "duration" | "narration">[]) {
  let start = 0;
  return scenes
    .map((s, i) => {
      const cue = `${i + 1}\n${stamp(start)} --> ${stamp(start + s.duration)}\n${s.narration}\n`;
      start += s.duration;
      return cue;
    })
    .join("\n");
}

/** The narration lines in order, one per line. */
export const toTranscript = (scenes: Pick<Scene, "narration">[]) => `${scenes.map((s) => s.narration).join("\n")}\n`;
