// The user's own styles (the style browser's Yours): a video file copied into <userData>/styles/<id>/, one row each in
// the DB's styles table, made pass by pass by "style" jobs (claude/index.ts). Main writes those rows; the renderer
// only lists them.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs, rmSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { dialog, type BrowserWindow } from "electron";
import type { VideoInfo } from "@shared/ipc";
import type { Options, UserStyle } from "@shared/types";
import * as db from "./db";
import { styleDir } from "./paths";
import { ffmpegPath, runFfmpeg } from "./render/ffmpeg";

const EXTS = ["mp4", "mov", "webm", "m4v"];
const UNREADABLE = "Couldn't read that file as a video. Use an mp4, mov or webm.";
/** Seconds. */
const MIN = 3;
const MAX = 120;

/** ffmpeg's output: stdout as bytes, the end of stderr as text. */
function ffmpeg(args: string[]): Promise<{ code: number | null; stdout: Buffer; stderr: string }> {
  return new Promise((done) => {
    const p = spawn(ffmpegPath(), ["-hide_banner", ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const out: Buffer[] = [];
    let stderr = "";
    p.stdout.on("data", (d: Buffer) => out.push(d));
    p.stderr.on("data", (d) => (stderr = (stderr + d).slice(-(1 << 16))));
    p.on("error", () => done({ code: -1, stdout: Buffer.alloc(0), stderr }));
    p.on("close", (code) => done({ code, stdout: Buffer.concat(out), stderr }));
  });
}

/** A regular video file ffmpeg can read: its length, size, frame rate and a 320-wide still at a third of it. There is
 *  no ffprobe: `ffmpeg -i` prints the header to stderr. Throws UNREADABLE. */
export async function probeVideo(path: string): Promise<VideoInfo> {
  try {
    if (!EXTS.includes(extname(path).slice(1).toLowerCase()) || !statSync(path).isFile()) throw new Error();
  } catch {
    throw new Error(UNREADABLE);
  }
  const { stderr } = await ffmpeg(["-i", path]);
  const d = /Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(stderr);
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
  // The first video stream that isn't cover art.
  const video = stderr.split("\n").find((l) => /Stream #.*: Video: /.test(l) && !/attached pic/.test(l)) ?? "";
  const size = /\b(\d{2,5})x(\d{2,5})\b/.exec(video);
  const fps = Number(/([\d.]+) fps/.exec(video)?.[1] ?? /([\d.]+) tbr/.exec(video)?.[1] ?? 0);
  if (!(duration > 0) || !size) throw new Error(UNREADABLE);
  const still = await ffmpeg(["-ss", (duration / 3).toFixed(2), "-i", path, "-frames:v", "1", "-vf", "scale=320:-2", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "4", "-"]);
  if (still.code !== 0 || !still.stdout.length) throw new Error(UNREADABLE);
  return { path, name: basename(path), duration, width: Number(size[1]), height: Number(size[2]), fps, poster: `data:image/jpeg;base64,${still.stdout.toString("base64")}` };
}

/** The open dialog (REPLIX_PICK_VIDEO answers it in tests): the picked file's probe, or null. */
export async function pickVideo(win: BrowserWindow | null): Promise<VideoInfo | null> {
  const opts = { properties: ["openFile" as const], filters: [{ name: "Videos", extensions: EXTS }] };
  const path = process.env.REPLIX_PICK_VIDEO ?? (win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)).filePaths[0];
  return path ? probeVideo(path) : null;
}

/** "M:SS" */
const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, "0")}`;

/** Trimmed name fields at their lengths, else "Invalid name". */
function names(input: { label: string; short: string }) {
  const label = input.label.trim();
  const short = input.short.trim();
  if (label.length < 1 || label.length > 40 || short.length < 1 || short.length > 16) throw new Error("Invalid name");
  return { label, short };
}

/** Copies the video into styles/<id>/ with a poster and adds the row (pass 0, no run): jobs.start("style") makes it. */
export async function createStyle(input: { path: string; label: string; short: string; description: string; tryOn: { html: string; options: Options; title: string } }): Promise<UserStyle> {
  const { label, short } = names(input);
  const description = input.description.trim();
  if (description.length > 160) throw new Error("Invalid description");
  const v = await probeVideo(input.path);
  if (v.duration > MAX) throw new Error(`This video is ${clock(v.duration)}. Use one up to 2:00, or trim it to the part you like first.`);
  if (v.duration < MIN) throw new Error("This video is too short. Use one of at least 3 seconds.");
  const id: UserStyle["id"] = `s-${randomUUID()}`;
  const dir = styleDir(id);
  const file = join(dir, `reference.${extname(input.path).slice(1).toLowerCase()}`);
  const poster = join(dir, "poster.jpg");
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(input.path, file);
    await runFfmpeg(["-ss", (v.duration / 3).toFixed(2), "-i", file, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "3", poster]);
  } catch {
    await fs.rm(dir, { recursive: true, force: true });
    throw new Error(UNREADABLE);
  }
  const style: UserStyle = {
    id,
    label,
    short,
    description,
    purpose: "",
    bestFor: "",
    length: "",
    ownCamera: false,
    reference: { file, name: v.name, duration: v.duration, width: v.width, height: v.height, fps: v.fps },
    poster,
    tryOn: input.tryOn,
    pass: 0,
    proof: null,
    run: null,
    createdAt: Date.now(),
    removed: false,
  };
  db.putStyle(style);
  return style;
}

export function renameStyle(id: string, input: { label: string; short: string }): UserStyle {
  const s = db.getStyle(id);
  if (!s) throw new Error("Invalid name");
  const renamed = { ...s, ...names(input) };
  db.putStyle(renamed);
  return renamed;
}

/** Leaves the list (its job was ended first: ipc); the files stay while a demo uses it (gcStyles). */
export function removeStyle(id: string): void {
  const s = db.getStyle(id);
  if (s) db.putStyle({ ...s, removed: true });
  gcStyles();
}

/** Removed styles no demo uses lose their row and their folder. After a remove and once at launch.
 *  ponytail: a demo that is deleted frees a removed style's folder only at the next launch. */
export function gcStyles(): void {
  for (const s of db.dropUnusedStyles()) rmSync(styleDir(s.id), { recursive: true, force: true });
}

/** At launch: no job survives a quit, so a style still `making` was stopped. */
export function stopStaleRuns(): void {
  for (const s of db.listStyles()) if (s.run?.state === "making") db.putStyle({ ...s, run: { ...s.run, state: "stopped" } });
}
