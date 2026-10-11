// Files made from a version, all mock except the text ones: the video
// (placeholder MP4), other sizes, a thumbnail, subtitles and a transcript.
import { videoFileName } from "./store";
import type { Scene } from "@shared/types";

/** "taskly-launch-teaser-v2" */
export const fileBase = (projectName: string, demoName: string, version: number | null) => videoFileName(projectName, demoName, version).replace(/\.mp4$/, "");

/** Every export is rendered at 1080p. */
export const RESOLUTION = "1080p";

/** Mock file size from the length: "12.4 MB" for 32 seconds. */
export const fileSize = (seconds: number) => `${(seconds * 0.3875).toFixed(1)} MB`;

/** Short share id for one version of one demo. */
export const shareId = (demoId: string, version: number) => `${demoId}${version.toString(36)}`;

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

/** Saves a URL or generated text under a file name. */
export function saveFile(name: string, source: string | Blob) {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  if (typeof source !== "string") window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
