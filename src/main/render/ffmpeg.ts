// Runs ffmpeg: REPLIX_FFMPEG, else the ffmpeg-static binary (unpacked from the asar in a packaged app).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

let ffmpeg: string | undefined;
export const ffmpegPath = () => (ffmpeg ??= process.env.REPLIX_FFMPEG ?? (createRequire(__filename)("ffmpeg-static") as string).replace(/app\.asar([\\/])/, "app.asar.unpacked$1")); // either separator: Windows paths use backslashes

/** Runs ffmpeg to completion; rejects with its last stderr lines. Abort kills it. */
export function runFfmpeg(args: string[], signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const p = spawn(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-4000)));
    const kill = () => p.kill("SIGKILL");
    signal?.addEventListener("abort", kill, { once: true });
    p.on("error", reject);
    p.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      if (signal?.aborted) reject(signal.reason);
      else if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed (${code}): ${err.trim().split("\n").slice(-6).join("\n")}`));
    });
  });
}
