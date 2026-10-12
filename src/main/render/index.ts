// OWNER: render engine agent. In-process API used by main (jobs, analysis snapshots).
//
// The player (resources/skill/replix-demo-video/player) runs in an offscreen BrowserWindow. Film
// frames: renderAt(t) + a frame number painted into a 1px row under the frame; the `paint` bitmap
// whose row carries that number is the frame (raw BGRA, piped into ffmpeg). In the app process,
// renderFilm runs the render CLI as a child process (keeps the UI responsive; TTS stays out of it).
import { app, BrowserWindow, nativeImage, session } from "electron";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import type { TargetBox, VideoFormat } from "@shared/types";
import type { RenderResult } from "@shared/ipc";
import { playerHtml } from "../paths";
import { abortError, ffmpegPath, probeDuration, runFfmpeg } from "./ffmpeg";
import { mixAudio, prepareNarration, ttsCached, type AudioScene, type Clip, type FilmAudio } from "./audio";

const SIZES: Record<VideoFormat, [number, number]> = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] };
const FPS = 30;
const isRender = () => process.argv.includes("--replix-render");

/* ---------------- player windows ---------------- */

let partitionReady = false;
function renderSession() {
  const ses = session.fromPartition("replix-render"); // in memory, separate from the app
  if (!partitionReady) {
    partitionReady = true;
    // Views are offline by contract: only local files and data/blob URLs load.
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|about|devtools|chrome):/i.test(d.url) }));
  }
  return ses;
}

async function playerWindow(width: number, height: number, deviceScaleFactor: number): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    show: false,
    width,
    height,
    useContentSize: true,
    frame: false,
    enableLargerThanScreen: true,
    webPreferences: { offscreen: { deviceScaleFactor }, session: renderSession(), backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  win.setContentSize(width, height); // the constructor clamps to the screen; offscreen windows can be larger
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  await win.loadFile(playerHtml());
  return win;
}

/** Runs a player call that returns a promise; page errors come back as Errors. */
async function call<T>(win: BrowserWindow, expr: string): Promise<T> {
  const r = await win.webContents.executeJavaScript(`Promise.resolve().then(() => ${expr}).then((v) => ({ v }), (e) => ({ e: String((e && e.message) || e) }))`);
  if (r.e) throw new Error(r.e);
  return r.v as T;
}

/* ---------------- snapshots ---------------- */

let snapWin: BrowserWindow | null = null;
let snapQueue: Promise<unknown> = Promise.resolve();
let snapIdle: NodeJS.Timeout | undefined;

/** Snapshots a view to PNG (2560×1440, the 1280×720 view @2x) and measures its [data-target] elements.
 *  `html` is the view's HTML content (not a path). Writes `png` and `targetsJson`, returns the boxes. */
export function snapshotView(html: string, png: string, targetsJson: string): Promise<TargetBox[]> {
  const job = snapQueue.then(() => snap(html, png, targetsJson));
  snapQueue = job.catch(() => undefined);
  return job;
}

async function snap(html: string, png: string, targetsJson: string): Promise<TargetBox[]> {
  clearTimeout(snapIdle);
  if (!snapWin || snapWin.isDestroyed()) snapWin = await playerWindow(1280, 720, 2);
  const boxes = await call<TargetBox[]>(snapWin, `window.__film.snapshot(${JSON.stringify(html)})`);
  let img = await snapWin.webContents.capturePage();
  const { width } = img.getSize();
  if (width !== 2560) img = img.resize({ width: 2560, height: 1440, quality: "best" });
  for (const f of [png, targetsJson]) mkdirSync(dirname(f), { recursive: true });
  writeFileSync(png, img.toPNG());
  writeFileSync(targetsJson, JSON.stringify(boxes, null, 2));
  // ponytail: one shared window, closed after 30s idle; a pool if analysis ever snapshots in parallel.
  snapIdle = setTimeout(() => {
    snapWin?.destroy();
    snapWin = null;
  }, 30_000);
  snapIdle.unref?.();
  return boxes;
}

/* ---------------- film loading ---------------- */

type Film = {
  format?: string;
  product?: { name?: string };
  views?: Record<string, string>;
  scenes: { duration: number; narration?: string }[];
  captions?: Record<string, unknown> | null;
  brand?: { mode?: string; name?: string; logo?: string | null };
  audio?: FilmAudio;
};

type Opened = {
  win: BrowserWindow;
  spec: Film;
  W: number;
  H: number;
  duration: number;
  clicks: number[];
  warnings: string[];
  capture: (n: number, t: number) => Promise<Buffer>;
};

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml" };
const dataUrl = (file: string) => `data:${MIME[extname(file).toLowerCase()] ?? "application/octet-stream"};base64,${readFileSync(file).toString("base64")}`;

/** SRT/VTT cues → [{ start, end, text }] (seconds). */
function parseSubtitles(text: string): { start: number; end: number; text: string }[] {
  const sec = (s: string) => {
    const m = /(?:(\d+):)?(\d+):(\d+)[.,](\d+)/.exec(s);
    return m ? (+(m[1] ?? 0) * 3600 + +m[2] * 60 + +m[3] + +`0.${m[4]}`) : NaN;
  };
  const cues: { start: number; end: number; text: string }[] = [];
  for (const block of text.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->");
    const cue = { start: sec(a), end: sec(b), text: lines.slice(i + 1).join(" ").replace(/<[^>]+>/g, "").trim() };
    if (Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.text) cues.push(cue);
  }
  return cues;
}

function readFilm(film: string, format?: VideoFormat): { spec: Film; views: Record<string, string> } {
  const file = resolve(film);
  let spec: Film;
  try {
    spec = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`cannot read ${file}: ${(e as Error).message}`);
  }
  if (format) spec.format = format;
  if (!spec.format || !(spec.format in SIZES)) spec.format = "16:9";
  const dir = dirname(file);
  const abs = (p: string) => (isAbsolute(p) ? p : join(dir, p));
  const views: Record<string, string> = {};
  for (const [id, p] of Object.entries(spec.views ?? {})) {
    if (existsSync(abs(p))) views[id] = readFileSync(abs(p), "utf8");
  }
  const logo = spec.brand?.logo;
  if (logo && !logo.startsWith("data:")) spec.brand!.logo = existsSync(abs(logo)) ? dataUrl(abs(logo)) : null;
  const subs = spec.captions?.subtitles;
  if (typeof subs === "string" && subs && existsSync(abs(subs))) spec.captions!.cues = parseSubtitles(readFileSync(abs(subs), "utf8"));
  if (spec.audio) {
    if (spec.audio.voiceover) spec.audio.voiceover = abs(spec.audio.voiceover);
    if (spec.audio.music && /[\\/]/.test(spec.audio.music)) spec.audio.music = abs(spec.audio.music);
  }
  return { spec, views };
}

async function openFilm(film: string, format?: VideoFormat): Promise<Opened> {
  const { spec, views } = readFilm(film, format);
  const [W, H] = SIZES[spec.format as VideoFormat];
  const win = await playerWindow(W, H + 1, 1);
  try {
    const info = await call<{ duration: number; clicks: number[]; warnings: string[] }>(win, `window.__film.load(${JSON.stringify(spec)}, ${JSON.stringify(views)}, { marker: true })`);
    const wc = win.webContents;
    wc.setFrameRate(240);
    let want = -1;
    let deliver: ((b: Buffer) => void) | null = null;
    wc.on("paint", (_e, _dirty, image) => {
      if (!deliver) return;
      const { width, height } = image.getSize();
      if (width !== W || height !== H + 1) return;
      const bmp = image.toBitmap();
      const o = H * W * 4; // first pixel of the marker row (BGRA)
      if ((bmp[o + 2] | (bmp[o + 1] << 8) | (bmp[o] << 16)) !== (want & 0xffffff)) return;
      const d = deliver;
      deliver = null;
      d(bmp.subarray(0, W * H * 4));
    });
    const capture = async (n: number, t: number) => {
      want = n;
      const got = new Promise<Buffer>((r) => (deliver = r));
      await wc.executeJavaScript(`window.__film.renderAt(${t}); window.__film.mark(${n & 0xffffff})`);
      for (let tries = 0; ; tries++) {
        let timer: NodeJS.Timeout | undefined;
        const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), 1500)));
        const buf = await Promise.race([got, late]);
        clearTimeout(timer);
        if (buf) return buf;
        if (tries >= 4) throw new Error(`frame ${n} (t=${t.toFixed(2)}s) never painted`);
        process.stderr.write(`warning: frame ${n} was slow to paint, repainting\n`);
        wc.invalidate();
      }
    };
    return { win, spec, W, H, ...info, capture };
  } catch (e) {
    win.destroy();
    throw e;
  }
}

const bitmapImage = (buf: Buffer, width: number, height: number) => nativeImage.createFromBitmap(buf, { width, height });

/* ---------------- frames (cheap verification) ---------------- */

/** Writes PNG frames of the film at the given times. Returns the files and player warnings. */
export async function renderFrames(film: string, outDir: string, times: number[], format?: VideoFormat): Promise<{ files: string[]; warnings: string[]; duration: number }> {
  const f = await openFilm(film, format);
  try {
    mkdirSync(outDir, { recursive: true });
    const files: string[] = [];
    let n = 1;
    for (const t of times) {
      const buf = await f.capture(n++, Math.min(Math.max(0, t), f.duration));
      const file = join(outDir, `frame-${t.toFixed(2)}s.png`);
      writeFileSync(file, bitmapImage(buf, f.W, f.H).toPNG());
      files.push(file);
    }
    return { files, warnings: f.warnings, duration: f.duration };
  } finally {
    f.win.destroy();
  }
}

/* ---------------- film → mp4 ---------------- */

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
  return isRender() ? renderHere(opts) : renderInChild(opts);
}

/** Default thumbnail: thumb.jpg next to video.mp4, <name>.thumb.jpg next to any other mp4 (so other sizes don't overwrite it). */
const defaultThumb = (out: string) => join(dirname(out), basename(out, extname(out)) === "video" ? "thumb.jpg" : `${basename(out, extname(out))}.thumb.jpg`);

async function renderHere(opts: RenderOptions): Promise<RenderResult> {
  const film = resolve(opts.film);
  const out = resolve(opts.out ?? join(dirname(film), "out", "video.mp4"));
  const thumb = resolve(opts.thumb ?? defaultThumb(out));
  const { signal } = opts;
  const emit = (o: object) => {
    if (opts.progress) appendFileSync(opts.progress, `${JSON.stringify(o)}\n`);
  };
  const check = () => {
    if (signal?.aborted) throw abortError();
  };
  emit({ t: "step", step: "open" });
  const f = await openFilm(film, opts.format);
  mkdirSync(dirname(out), { recursive: true });
  const tmp = mkdtempSync(join(dirname(out), ".render-"));
  let ff: ReturnType<typeof spawn> | null = null;
  try {
    for (const w of f.warnings) process.stderr.write(`warning: ${w}\n`);
    const scenes: AudioScene[] = [];
    let start = 0;
    for (const s of f.spec.scenes) {
      const d = Math.max(0.5, Number(s.duration) || 5);
      scenes.push({ start, duration: d, narration: String(s.narration ?? "") });
      start += d;
    }
    // TTS runs while frames render. Never rejects (an unhandled rejection would kill the process).
    const narration = prepareNarration(f.spec.audio, scenes, f.duration).then(
      (clips): { clips: Clip[]; err?: Error } => ({ clips }),
      (err: Error) => ({ clips: [] as Clip[], err }),
    );

    emit({ t: "step", step: "prepare" });
    // Warm-up: paint each scene once so every image and font is decoded before frame 0.
    let n = 1;
    for (const s of scenes) await f.capture(n++, s.start + s.duration / 2);

    const video = join(tmp, "video.mp4");
    const proc = spawn(ffmpegPath(), [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "rawvideo", "-pix_fmt", "bgra", "-s", `${f.W}x${f.H}`, "-r", String(FPS), "-i", "-",
      "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
      "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      "-movflags", "+faststart", video,
    ], { stdio: ["pipe", "ignore", "pipe"] });
    ff = proc;
    let ffErr = "";
    proc.stderr!.on("data", (d) => (ffErr = (ffErr + d).slice(-4000)));
    proc.stdin!.on("error", () => {}); // reported through the exit code
    const done = new Promise<number>((r) => proc.on("close", (code) => r(code ?? 1)));
    const kill = () => proc.kill("SIGKILL");
    signal?.addEventListener("abort", kill, { once: true });

    const N = Math.max(1, Math.round(f.duration * FPS));
    const thumbFrame = Math.min(N - 1, Math.round((scenes[0].duration / 2) * FPS));
    let thumbBuf: Buffer | null = null;
    const t0 = Date.now();
    let scene = -1;
    let pct = -1;
    for (let i = 0; i < N; i++) {
      check();
      const t = i / FPS;
      let si = scenes.length - 1;
      while (si > 0 && t < scenes[si].start) si--;
      if (si !== scene) emit({ t: "scene", index: (scene = si), of: scenes.length });
      const buf = await f.capture(n++, t);
      if (i === thumbFrame) thumbBuf = Buffer.from(buf);
      if (!proc.stdin!.write(buf)) await Promise.race([once(proc.stdin!, "drain"), done]);
      const p = Math.floor((i / N) * 100);
      if (p > pct) emit({ t: "pct", pct: +(((pct = p) / 100) * 0.9).toFixed(3) });
    }
    proc.stdin!.end();
    const code = await done;
    const secs = (Date.now() - t0) / 1000;
    process.stderr.write(`rendered ${N} frames (${f.W}x${f.H}) in ${secs.toFixed(1)}s: ${(N / secs).toFixed(1)} fps, ${(secs / f.duration).toFixed(2)}s per video second\n`);
    signal?.removeEventListener("abort", kill);
    check();
    if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${ffErr.trim().split("\n").slice(-6).join("\n")}`);
    f.win.destroy();

    emit({ t: "step", step: "narration" });
    // TTS had the whole frame render to work; give it a bounded extra wait (longer while the voice
    // model still has to download), then go on without narration rather than hang.
    const wait = ttsCached() ? 120_000 : 600_000;
    let timer: NodeJS.Timeout | undefined;
    const nar = await Promise.race([
      narration,
      new Promise<{ clips: Clip[]; err: Error }>((r) => (timer = setTimeout(() => r({ clips: [], err: new Error(`timed out after ${wait / 1000}s`) }), wait))),
      new Promise<{ clips: Clip[]; err: Error }>((r) => signal?.addEventListener("abort", () => r({ clips: [], err: new Error("cancelled") }), { once: true })),
    ]);
    clearTimeout(timer);
    if (nar.err) process.stderr.write(`warning: narration skipped (${nar.err.message}); the video has no voice\n`);
    check();
    emit({ t: "pct", pct: 0.93 });
    const audio = await mixAudio({
      dir: tmp, duration: f.duration, clips: nar.clips, clicks: f.clicks, audio: f.spec.audio, signal,
      onStep: (step) => emit({ t: "step", step }),
    });
    emit({ t: "pct", pct: 0.96 });
    emit({ t: "step", step: "captions" }); // captions are burned into the frames
    emit({ t: "step", step: "final" });
    if (audio) {
      const muxed = join(tmp, "muxed.mp4");
      await runFfmpeg(["-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-t", f.duration.toFixed(3), "-movflags", "+faststart", muxed], signal);
      renameSync(muxed, out);
    } else renameSync(video, out);
    if (thumbBuf) {
      let img = bitmapImage(thumbBuf, f.W, f.H);
      if (f.W > 1280) img = img.resize({ width: 1280, quality: "best" });
      mkdirSync(dirname(thumb), { recursive: true });
      writeFileSync(thumb, img.toJPEG(85));
    }
    emit({ t: "pct", pct: 1 });
    return { video: out, thumb, duration: probeDuration(out) || f.duration };
  } finally {
    ff?.kill("SIGKILL");
    if (!f.win.isDestroyed()) f.win.destroy();
    rmSync(tmp, { recursive: true, force: true });
  }
}

/* ---------------- the CLI as a child process (app mode) ---------------- */

/** argv that starts the render CLI: [executable, ...args]. */
export function renderArgv(): string[] {
  // This machine class (Linux without a setuid chrome-sandbox / userns) can't start Chromium's sandbox.
  // The render windows only load local files with scripts disabled in views and the network blocked.
  const noSandbox = process.platform === "linux" ? ["--no-sandbox"] : [];
  return app.isPackaged ? [process.execPath, ...noSandbox, "--replix-render"] : [process.execPath, app.getAppPath(), ...noSandbox, "--replix-render"];
}

const shellQuote = (s: string) =>
  process.platform === "win32" ? (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s) : /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`;

/** The shell command line Claude uses to run the render CLI (goes into job.json `tools.render`). */
export function renderCommand(): string {
  return renderArgv().map(shellQuote).join(" ");
}

function renderInChild(opts: RenderOptions): Promise<RenderResult> {
  const [exe, ...base] = renderArgv();
  const args = [...base, "film", resolve(opts.film)];
  if (opts.format) args.push("--format", opts.format);
  if (opts.out) args.push("--out", resolve(opts.out));
  if (opts.thumb) args.push("--thumb", resolve(opts.thumb));
  if (opts.progress) args.push("--progress", resolve(opts.progress));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolvePromise, reject) => {
    if (opts.signal?.aborted) return reject(abortError());
    const child = spawn(exe, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err = (err + d).slice(-8000)));
    // SIGTERM lets the CLI clean up; SIGKILL if it doesn't exit soon.
    const stop = () => {
      child.kill("SIGTERM");
      setTimeout(() => child.exitCode === null && child.kill("SIGKILL"), 5000).unref();
    };
    opts.signal?.addEventListener("abort", stop, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", stop);
      if (opts.signal?.aborted) return reject(abortError());
      const last = out.trim().split("\n").pop() ?? "";
      if (code === 0) {
        try {
          return resolvePromise(JSON.parse(last) as RenderResult);
        } catch {
          /* fall through */
        }
      }
      const msg = err.split("\n").filter((l) => /error/i.test(l) && !/^\[\d+:/.test(l)).pop() || err.trim().split("\n").pop() || `exit ${code}`;
      reject(new Error(`Rendering failed: ${msg.replace(/^replix-render: (error: )?/, "")}`));
    });
  });
}
