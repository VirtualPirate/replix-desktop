// OWNER: render engine agent. Finds ffmpeg/ffprobe and runs them.
// Order: REPLIX_FFMPEG / REPLIX_FFPROBE, the PATH (plus the login shell's PATH, which GUI apps on
// macOS don't inherit), then the ffmpeg-static / ffprobe-static npm packages.
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, dirname, join } from "node:path";

const exe = (name: string) => (process.platform === "win32" ? `${name}.exe` : name);
const unpacked = (p: string) => p.replace(`app.asar${process.platform === "win32" ? "\\" : "/"}`, `app.asar.unpacked${process.platform === "win32" ? "\\" : "/"}`);

let loginPath: string | null | undefined;
function pathDirs(): string[] {
  const dirs = (process.env.PATH ?? "").split(delimiter);
  if (loginPath === undefined) {
    loginPath = null;
    if (process.platform !== "win32") {
      try {
        loginPath = execFileSync(process.env.SHELL || "/bin/sh", ["-lc", 'printf %s "$PATH"'], { encoding: "utf8", timeout: 3000 });
      } catch {
        /* no login shell */
      }
    }
  }
  return [...dirs, ...(loginPath?.split(delimiter) ?? []), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].filter(Boolean);
}

function find(name: "ffmpeg" | "ffprobe"): string {
  const env = process.env[name === "ffmpeg" ? "REPLIX_FFMPEG" : "REPLIX_FFPROBE"];
  if (env && existsSync(env)) return env;
  // REPLIX_FFMPEG=/x/ffmpeg also points at /x/ffprobe.
  const sibling = process.env.REPLIX_FFMPEG && join(dirname(process.env.REPLIX_FFMPEG), exe(name));
  if (sibling && existsSync(sibling)) return sibling;
  for (const d of pathDirs()) {
    const p = join(d, exe(name));
    if (existsSync(p)) return p;
  }
  const req = createRequire(__filename);
  try {
    const p = name === "ffmpeg" ? (req("ffmpeg-static") as string) : (req("ffprobe-static") as { path: string }).path;
    if (p && existsSync(unpacked(p))) return unpacked(p);
  } catch {
    /* not installed */
  }
  throw new Error(`${name} not found. Install ffmpeg or set REPLIX_FFMPEG to its path.`);
}

let ffmpeg: string | undefined;
let ffprobe: string | undefined;
export const ffmpegPath = () => (ffmpeg ??= find("ffmpeg"));
export const ffprobePath = () => (ffprobe ??= find("ffprobe"));

const abortError = () => Object.assign(new Error("Render cancelled"), { name: "AbortError" });

/** Runs ffmpeg to completion; rejects with its last stderr lines. Abort kills it. */
export function runFfmpeg(args: string[], signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const p = spawn(ffmpegPath(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-4000)));
    const kill = () => p.kill("SIGKILL");
    signal?.addEventListener("abort", kill, { once: true });
    p.on("error", reject);
    p.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      if (signal?.aborted) reject(abortError());
      else if (code === 0) resolve();
      else reject(new Error(`ffmpeg failed (${code}): ${err.trim().split("\n").slice(-6).join("\n")}`));
    });
  });
}

/** Duration in seconds (0 if unknown). */
export function probeDuration(file: string): number {
  try {
    const out = execFileSync(ffprobePath(), ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" });
    return parseFloat(out.trim()) || 0;
  } catch {
    return 0;
  }
}

export { abortError };
