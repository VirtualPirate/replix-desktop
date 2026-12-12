// The render engine: a demo's index.html → mp4.
//
// The compositor page (resources/render/frame.html) shows the demo in a same-origin iframe whose time is
// virtual (resources/render/clock.js, inserted as the demo's first script), letterboxed in the W×H
// frame, with auto zoom and the caption layer on top. Two passes: the probe plays the demo to the end
// without capturing (→ its timeline: captions and pointer events); the capture reloads it and, for
// each frame, advances the clock by 1/fps s (options.fps: 30 or 60) and paints the frame number into
// a 1px row under the frame; the `paint` bitmap whose row carries that number is the frame (raw BGRA,
// piped into ffmpeg).
// The render CLI calls renderVideo in its own process; the app's jobs call renderInChild, which runs
// the render CLI as a child process (keeps the UI responsive; TTS stays out of it).
import { app, BrowserWindow, nativeImage, session } from "electron";
import { spawn } from "node:child_process";
import { trackGroup } from "../children";
import { once } from "node:events";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Box, CaptionFont, Options, Timeline } from "@shared/types";
import { captionStyles } from "@shared/captions";
import { isUserTrack, renderSteps, SIZES } from "@shared/options";
import { getMusic } from "../db";
import { resourcesDir } from "../paths";
import { ffmpegPath, runFfmpeg } from "./ffmpeg";
import { mixAudio, prepareVoice, SFX, type Clip, type MusicBed } from "./audio";
import { FULL, zoomRect } from "./zoom";

const LIMIT_S = 330; // a demo that plays longer than this never finished
/** Seconds a caption needs on screen so the voice can say it at 1×: base + perWord × words. */
export const CAPTION_HOLD = { base: 1.2, perWord: 0.45 };
const FADE_S = 0.15; // caption fade in/out

/** The caption fonts bundled in resources/render/fonts (frame.js declares their @font-face). */
const FONTS: Record<CaptionFont, string> = {
  sans: '"Inter", sans-serif',
  serif: '"DM Serif Display", Georgia, serif',
  mono: '"JetBrains Mono", monospace',
  rounded: '"Nunito", sans-serif',
  condensed: '"Oswald", "Arial Narrow", sans-serif',
};

const renderDir = () => join(resourcesDir(), "render");

/* ---------------- the compositor window ---------------- */

let partitionReady = false;
function renderSession() {
  const ses = session.fromPartition("replix-render"); // in memory, separate from the app
  if (!partitionReady) {
    partitionReady = true;
    // Demos are offline by contract: local files, data/blob URLs and the skeleton's Google Fonts.
    ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|about|devtools|chrome):|^https:\/\/fonts\.(googleapis|gstatic)\.com\//i.test(d.url) }));
  }
  return ses;
}

/** Runs a page call that returns a promise; page errors come back as Errors. */
async function call<T>(win: BrowserWindow, expr: string): Promise<T> {
  const wc = win.webContents;
  // A page that crashed (out of memory, killed) never answers: fail now, not at the job's time limit.
  if (wc.isCrashed()) throw new Error("the page crashed");
  let off = () => {};
  const gone = new Promise<never>((_, reject) => {
    const on = (_e: unknown, d: { reason: string }) => reject(new Error(`the page crashed (${d.reason})`));
    wc.once("render-process-gone", on);
    off = () => wc.off("render-process-gone", on);
  });
  try {
    const r = await Promise.race([wc.executeJavaScript(`Promise.resolve().then(() => ${expr}).then((v) => ({ v }), (e) => ({ e: String((e && e.message) || e) }))`), gone]);
    if (r.e) throw new Error(r.e);
    return r.v as T;
  } finally {
    off();
  }
}

/** The demo's HTML with the virtual clock as its first script; relative URLs resolve next to the file. */
function demoHtml(file: string): string {
  const html = readFileSync(file, "utf8");
  const head = `<base href="${pathToFileURL(dirname(file)).href}/"><style>*{scroll-behavior:auto!important}</style><script>${readFileSync(join(renderDir(), "clock.js"), "utf8")}</script>`;
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m) return html.slice(0, m.index + m[0].length) + head + html.slice(m.index + m[0].length);
  }
  return head + html;
}

type View = { rect: Box; cap: { text: string; alpha: number } | null };
type Probe = { timeline: Timeline; done: boolean; errors: string[] };

type Demo = Probe & {
  win: BrowserWindow;
  W: number;
  H: number;
  /** The letterbox rect: where the stage sits in the frame. */
  box: Box;
  /** Reloads the demo for capturing (the probe played it to the end). */
  replay(): Promise<void>;
  /** Frame i (at i/fps s) as raw BGRA, W×H. */
  capture(i: number, view: View): Promise<Buffer>;
  /** What frame i shows with these options: zoom and caption. */
  view(i: number): View;
};

/** Opens the compositor on a demo and probes it (plays it to the end): its timeline. `scale` 2: 4K. */
async function openDemo(file: string, options: Options, scale = 1): Promise<Demo> {
  const html = demoHtml(resolve(file));
  const [W, H] = SIZES[options.format].map((x) => x * scale);
  const win = new BrowserWindow({
    show: false,
    width: W,
    height: H + 1,
    useContentSize: true,
    frame: false,
    enableLargerThanScreen: true,
    webPreferences: { offscreen: { deviceScaleFactor: 1 }, session: renderSession(), backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  try {
    win.setContentSize(W, H + 1); // the constructor clamps to the screen; offscreen windows can be larger
    win.webContents.setAudioMuted(true);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    await win.loadFile(join(renderDir(), "frame.html"));
    // Caption size scales with the frame's short side, as in the app's preview.
    const caption = captionStyles(options, Math.min(W, H) / 540, FONTS);
    const box = await call<Box>(win, `__frame.setup(${W}, ${H}, ${JSON.stringify(options)}, ${JSON.stringify(caption)})`);
    await call(win, `__frame.load(${JSON.stringify(html)})`);
    const probe = await call<Probe>(win, `__frame.probe(${LIMIT_S * 1000})`);
    const { captions, pointer, camera } = probe.timeline;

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
    let mark = 0;
    const capture = async (i: number, view: View) => {
      want = ++mark;
      const got = new Promise<Buffer>((r) => (deliver = r));
      await call(win, `__frame.show(${i}, ${JSON.stringify(view)}, ${want & 0xffffff})`);
      for (let tries = 0; ; tries++) {
        let timer: NodeJS.Timeout | undefined;
        // A paint takes longer the more pixels it has: 4K (scale 2, four times HD's) gets four times as long per try.
        const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), 1500 * scale ** 2)));
        const buf = await Promise.race([got, late]);
        clearTimeout(timer);
        if (buf) return buf;
        if (wc.isCrashed()) throw new Error(`the page crashed at frame ${i} (t=${(i / options.fps).toFixed(2)}s)`);
        if (tries >= 4) throw new Error(`frame ${i} (t=${(i / options.fps).toFixed(2)}s) never painted`);
        process.stderr.write(`warning: frame ${i} was slow to paint, repainting\n`);
        wc.invalidate();
      }
    };
    const view = (i: number): View => {
      const t = i / options.fps;
      const c = options.captions ? captions.find((c) => t >= c.start && t < c.end) : undefined;
      return {
        rect: options.autoZoom && !camera ? zoomRect(pointer, t) : FULL,
        cap: c ? { text: c.text, alpha: Math.min(1, (t - c.start) / FADE_S, (c.end - t) / FADE_S) } : null,
      };
    };
    const captionText = captions.map((c) => c.text).join(" ");
    return { ...probe, win, W, H, box, capture, view, replay: () => call(win, `__frame.load(${JSON.stringify(html)}, ${JSON.stringify(captionText)})`) };
  } catch (e) {
    win.destroy();
    throw e;
  }
}

/** What's wrong with a probed demo, for the agent (the `timeline` command) and the logs. */
function warnings(d: Probe): string[] {
  const w = d.errors.map((e) => `page error: ${e}`);
  if (!d.done) w.push(`the demo never finished: play() did not return within ${LIMIT_S} s`);
  d.timeline.captions.forEach((c, i) => {
    const words = c.text.trim().split(/\s+/).filter(Boolean).length;
    const need = CAPTION_HOLD.base + CAPTION_HOLD.perWord * words;
    const held = c.end - c.start;
    if (held < need - 1e-6) w.push(`caption ${i + 1} ("${c.text}") is on screen ${held.toFixed(2)} s; ${words} words need ${need.toFixed(1)} s`);
  });
  for (const s of d.timeline.sfx ?? []) if (!(s.type in SFX)) w.push(`sfx at ${s.time} s: there is no sound "${s.type}" (${Object.keys(SFX).join(", ")})`);
  for (const p of d.timeline.pointer) {
    const b = p.box;
    if (!(b.w > 0 && b.h > 0) || b.x + b.w <= 0 || b.y + b.h <= 0 || b.x >= 1280 || b.y >= 800) w.push(`${p.type} at ${p.time} s: its target is not on the stage (${JSON.stringify(b)})`);
  }
  return w;
}

const unfinished = (d: Probe) => new Error(`the demo never finished: play() did not return within ${LIMIT_S} s${d.errors.length ? ` (page error: ${d.errors[0]})` : ""}`);
const frameCount = (tl: Timeline, fps: number) => Math.max(1, Math.round(tl.duration * fps));
const image = (buf: Buffer, width: number, height: number) => nativeImage.createFromBitmap(buf, { width, height });

/* ---------------- timeline and frames (the agent's checks) ---------------- */

/** Plays the demo to the end: its timeline and what's wrong with it. */
export async function probeTimeline(file: string, options: Options): Promise<Timeline & { warnings: string[] }> {
  const d = await openDemo(file, options);
  d.win.destroy();
  return { ...d.timeline, warnings: warnings(d) };
}

/** Writes composed PNG stills (letterbox, zoom, captions) at the given times. */
export async function renderFrames(file: string, outDir: string, times: number[], options: Options): Promise<{ files: string[]; warnings: string[]; duration: number }> {
  const d = await openDemo(file, options);
  try {
    const last = frameCount(d.timeline, options.fps) - 1;
    const at = times.map((t) => Math.min(last, Math.max(0, Math.round(t * options.fps))));
    const files = times.map((t) => join(outDir, `frame-${t.toFixed(2)}s.png`));
    mkdirSync(outDir, { recursive: true });
    await d.replay();
    for (const i of [...new Set(at)].sort((a, b) => a - b)) {
      const png = image(await d.capture(i, d.view(i)), d.W, d.H).toPNG();
      at.forEach((j, k) => j === i && writeFileSync(files[k], png));
    }
    return { files, warnings: warnings(d), duration: d.timeline.duration };
  } finally {
    d.win.destroy();
  }
}

/* ---------------- index.html → mp4 ---------------- */

export type VideoResult = { video: string; thumb: string; frame: string; duration: number; caption: string | null };
/** `scale` 2: twice the format's size each way (4K: 3840×2160 for 16:9). */
export type VideoOptions = { html: string; options: Options; out: string; scale?: number; progress?: string; signal?: AbortSignal };

/** Renders a demo to an mp4, with thumb.jpg and frame.jpg next to it (in this process: the render CLI). `music`: the
 *  bed for options.music, resolved by the CLI. */
export async function renderVideo(o: VideoOptions, music: MusicBed | null): Promise<VideoResult> {
  const out = resolve(o.out);
  const dir = dirname(out);
  const files = { thumb: join(dir, "thumb.jpg"), frame: join(dir, "frame.jpg") };
  const { signal, options } = o;
  const labels = renderSteps(options);
  // One progress line per render step, labelled as the progress card lists them.
  const step = (prefix: string) => {
    const label = labels.find((l) => l.startsWith(prefix));
    if (label && o.progress) appendFileSync(o.progress, `${JSON.stringify({ t: "step", label })}\n`);
  };
  const d = await openDemo(o.html, options, o.scale);
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(dir, ".render-"));
  let ff: ReturnType<typeof spawn> | null = null;
  try {
    for (const w of warnings(d)) process.stderr.write(`warning: ${w}\n`);
    if (!d.done) throw unfinished(d);
    const tl = d.timeline;
    const N = frameCount(tl, options.fps);
    const D = N / options.fps;
    // TTS runs while frames render. Never rejects (an unhandled rejection would kill the process).
    const voice = prepareVoice(tl.captions, options.voice, D).then(
      (clips): { clips: Clip[]; err?: Error } => ({ clips }),
      (err: Error) => ({ clips: [] as Clip[], err }),
    );

    step("Recording");
    await d.replay();
    const video = join(tmp, "video.mp4");
    const proc = spawn(ffmpegPath(), [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "rawvideo", "-pix_fmt", "bgra", "-s", `${d.W}x${d.H}`, "-r", String(options.fps), "-i", "-",
      "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
      "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
      "-movflags", "+faststart", video,
    ], { stdio: ["pipe", "ignore", "pipe"] });
    ff = proc;
    let ffErr = "";
    proc.stderr!.on("data", (b) => (ffErr = (ffErr + b).slice(-4000)));
    proc.stdin!.on("error", () => {}); // reported through the exit code
    proc.on("error", (e) => (ffErr += e.message)); // a spawn failure (ENOENT): close follows with a nonzero code
    const done = new Promise<number>((r) => proc.on("close", (code) => r(code ?? 1)));
    const kill = () => proc.kill("SIGKILL");
    signal?.addEventListener("abort", kill, { once: true });

    // The clean frame (no captions, no zoom): at the first caption, or a third in.
    const first = tl.captions[0];
    const cleanAt = Math.min(N - 1, Math.round((first ? first.start + Math.min(1, (first.end - first.start) / 2) : D / 3) * options.fps));
    let clean: Buffer | null = null;
    const t0 = Date.now();
    for (let i = 0; i < N; i++) {
      signal?.throwIfAborted();
      if (i === cleanAt) clean = await d.capture(i, { rect: FULL, cap: null });
      const buf = await d.capture(i, d.view(i));
      if (!proc.stdin!.write(buf)) await Promise.race([once(proc.stdin!, "drain"), done]);
    }
    proc.stdin!.end();
    const code = await done;
    const secs = (Date.now() - t0) / 1000;
    process.stderr.write(`rendered ${N} frames (${d.W}x${d.H}) in ${secs.toFixed(1)}s: ${(N / secs).toFixed(1)} fps, ${(secs / D).toFixed(2)}s per video second\n`);
    signal?.removeEventListener("abort", kill);
    signal?.throwIfAborted();
    if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${ffErr.trim().split("\n").slice(-6).join("\n")}`);
    d.win.destroy();
    step("Adding captions"); // drawn into the frames

    let clips: Clip[] = [];
    if (options.voice !== "off") {
      step("Adding the voice");
      // TTS had the whole capture to work; give it a bounded extra wait, then go on without a
      // voice rather than hang.
      const wait = 120_000;
      let timer: NodeJS.Timeout | undefined;
      const v = await Promise.race([
        voice,
        new Promise<{ clips: Clip[]; err: Error }>((r) => (timer = setTimeout(() => r({ clips: [], err: new Error(`timed out after ${wait / 1000}s`) }), wait))),
        new Promise<{ clips: Clip[]; err: Error }>((r) => signal?.addEventListener("abort", () => r({ clips: [], err: new Error("cancelled") }), { once: true })),
      ]);
      clearTimeout(timer);
      if (v.err) process.stderr.write(`warning: voice skipped (${v.err.message}); the video has no voice\n`);
      clips = v.clips;
    }
    signal?.throwIfAborted();
    const clicks = tl.pointer.filter((p) => p.type === "click").map((p) => p.time);
    const sfx = (tl.sfx ?? []).filter((s) => s.type in SFX);
    const audio = await mixAudio({ dir: tmp, duration: D, clips, clicks, sfx, music, signal, onMusic: () => step("Adding music") });
    if (audio) {
      const muxed = join(tmp, "muxed.mp4");
      await runFfmpeg(["-i", video, "-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-t", D.toFixed(3), "-movflags", "+faststart", muxed], signal);
      renameSync(muxed, out);
    } else renameSync(video, out);

    const still = image(clean!, d.W, d.H);
    writeFileSync(files.thumb, still.resize({ width: 640, quality: "best" }).toJPEG(85));
    writeFileSync(files.frame, still.crop({ x: d.box.x, y: d.box.y, width: d.box.w, height: d.box.h }).resize({ width: 1280, height: 800, quality: "best" }).toJPEG(90));
    return { video: out, ...files, duration: D, caption: first?.text ?? null };
  } finally {
    ff?.kill("SIGKILL");
    if (!d.win.isDestroyed()) d.win.destroy();
    rmSync(tmp, { recursive: true, force: true });
  }
}

/* ---------------- the CLI as a child process (app mode) ---------------- */

/** argv that starts the render CLI: [executable, ...args]. */
function renderArgv(): string[] {
  // This machine class (Linux without a setuid chrome-sandbox / userns) can't start Chromium's sandbox.
  // The render window only loads local files, with the network blocked but for Google Fonts.
  const noSandbox = process.platform === "linux" ? ["--no-sandbox"] : [];
  return app.isPackaged ? [process.execPath, ...noSandbox, "--replix-render"] : [process.execPath, app.getAppPath(), ...noSandbox, "--replix-render"];
}

export const shellQuote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);

/** The shell command line prefix of the render CLI (job.json `tools`). */
export function renderCommand(): string {
  return renderArgv().map(shellQuote).join(" ");
}

/** The render CLI in a child process: `args` after `--replix-render`. Resolves with its exit code and output once
 *  it has exited; rejects if `signal` stopped it. */
export function runRenderCli(args: string[], signal?: AbortSignal): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const [exe, ...base] = renderArgv();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolvePromise, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    // Own process group: a stop reaches its ffmpeg and Chromium helpers too.
    const child = spawn(exe, [...base, ...args], { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const untrack = trackGroup(child.pid);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (b) => (stdout += b));
    child.stderr.on("data", (b) => (stderr = (stderr + b).slice(-8000)));
    // SIGTERM lets the CLI clean up (it exits within 3 s, also when the app quits now); SIGKILL if it doesn't.
    const kill = (sig: NodeJS.Signals) => {
      try {
        process.kill(-child.pid!, sig);
      } catch {
        /* already gone */
      }
    };
    const stop = () => {
      kill("SIGTERM");
      setTimeout(() => child.exitCode === null && kill("SIGKILL"), 5000).unref();
    };
    signal?.addEventListener("abort", stop, { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      untrack();
      signal?.removeEventListener("abort", stop);
      if (signal?.aborted) return reject(signal.reason);
      resolvePromise({ code, stdout, stderr });
    });
  });
}

/** renderVideo in a child process (the render CLI's `video` command). */
export async function renderInChild(o: VideoOptions): Promise<VideoResult> {
  const out = resolve(o.out);
  const optionsFile = join(dirname(out), "options.json");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(optionsFile, JSON.stringify(o.options, null, 2));
  const args = ["video", resolve(o.html), "--options", optionsFile, "--out", out];
  if (o.progress) args.push("--progress", resolve(o.progress));
  if (o.scale) args.push("--scale", String(o.scale));
  // The child has its own userData (no DB): a user track goes as its file and loudness. Without a row, the CLI says
  // "music file not given".
  const track = isUserTrack(o.options.music) ? getMusic(o.options.music) : null;
  if (track) args.push("--music", track.file, "--music-lufs", String(track.lufs));
  const { code, stdout, stderr } = await runRenderCli(args, o.signal);
  const last = stdout.trim().split("\n").pop() ?? "";
  if (code === 0) {
    try {
      return JSON.parse(last) as VideoResult;
    } catch {
      /* fall through */
    }
  }
  const msg = stderr.split("\n").filter((l) => /error/i.test(l) && !/^\[\d+:/.test(l)).pop() || stderr.trim().split("\n").pop() || `exit ${code}`;
  throw new Error(`Rendering failed: ${msg.replace(/^replix-render: (error: )?/, "")}`);
}
