// Headless render CLI: `<electron> <app> --replix-render <cmd> …`.
//   video <index.html> [--options options.json] [--out video.mp4] [--progress p.jsonl] [--scale 2] [--music <file> --music-lufs <n>]
//       writes video.mp4 + thumb.jpg + frame.jpg; prints {"video","thumb","frame","duration","caption"}; --scale 2: 4K
//       --music, --music-lufs: the user track a `u-…` music option names (this process can't read the app's DB)
//   frames <index.html> <outDir> <t1,t2,…> [--options options.json]
//       composed PNG stills (letterbox, zoom, captions) at those times
//   timeline <index.html>
//       prints the timeline JSON plus `warnings` (short caption holds, never finished, page errors, …)
import { app } from "electron";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Options } from "@shared/types";
import { checkOptions, DEFAULT_OPTIONS, isUserTrack } from "@shared/options";
import { bundledMusic, type MusicBed } from "./audio";
import { probeTimeline, renderFrames, renderVideo } from "./index";

export const isRenderMode = (argv: string[]) => argv.includes("--replix-render");

const USAGE = `usage: --replix-render video <index.html> [--options options.json] [--out video.mp4] [--progress progress.jsonl] [--scale 2] [--music <file> --music-lufs <n>]
       --replix-render frames <index.html> <outDir> <t1,t2,...> [--options options.json]
       --replix-render timeline <index.html>`;

function parse(argv: string[]) {
  const rest = argv.slice(argv.indexOf("--replix-render") + 1);
  const pos: string[] = [];
  const opt: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (["--options", "--out", "--progress", "--scale", "--music", "--music-lufs"].includes(a)) opt[a.slice(2)] = rest[++i] ?? "";
    else if (!a.startsWith("--")) pos.push(a); // other --switches are Chromium's (e.g. --no-sandbox)
  }
  return { cmd: pos[0], args: pos.slice(1), opt };
}

function readOptions(file: string | undefined): Options {
  if (!file) return DEFAULT_OPTIONS;
  try {
    return checkOptions(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    throw new Error(`${file}: ${(e as Error).message}`);
  }
}

/** The bed for options.music: a bundled id through TRACKS, a user track's (`u-…`) through --music and --music-lufs. */
function musicBed(options: Options, opt: Record<string, string>): MusicBed | null {
  if (options.music === "off") return null;
  if (!isUserTrack(options.music)) return bundledMusic(options.music);
  if (!opt.music) throw new Error("music file not given");
  const lufs = parseFloat(opt["music-lufs"] ?? "");
  if (!Number.isFinite(lufs)) throw new Error("music loudness not given (--music-lufs)");
  return { file: resolve(opt.music), lufs };
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};

export async function runRenderCli(argv: string[]): Promise<void> {
  // Before ready: own throwaway profile, 1x scale, exact sRGB, quiet logs. A render that was killed
  // (quit, delete) never removed its profile: those of processes that are gone go first.
  for (const name of readdirSync(tmpdir())) {
    const pid = Number(/^replix-render-(\d+)-/.exec(name)?.[1]);
    if (pid && !alive(pid)) rmSync(join(tmpdir(), name), { recursive: true, force: true });
  }
  const profile = mkdtempSync(join(tmpdir(), `replix-render-${process.pid}-`));
  app.setPath("userData", profile);
  app.commandLine.appendSwitch("force-device-scale-factor", "1");
  app.commandLine.appendSwitch("force-color-profile", "srgb");
  app.commandLine.appendSwitch("log-level", "3");
  // Repeatable frames: animations stay on the main thread (the virtual clock drives them) and every
  // raster redraws whole tiles. Without these, two renders differ by 1-2 levels in a few frames.
  app.commandLine.appendSwitch("disable-threaded-animation");
  app.commandLine.appendSwitch("disable-partial-raster");
  app.on("window-all-closed", () => {}); // keep running between windows
  const ac = new AbortController();
  // A stop aborts the render; if that hangs (an ffmpeg that never closes), exit anyway.
  for (const sig of ["SIGTERM", "SIGINT"] as const)
    process.on(sig, () => {
      ac.abort();
      setTimeout(() => app.exit(1), 3000);
    });

  let code = 1;
  try {
    const { cmd, args, opt } = parse(argv);
    await app.whenReady();
    app.dock?.hide();
    const print = (v: unknown) => process.stdout.write(`${JSON.stringify(v, null, 2)}\n`);
    if (cmd === "video" && args.length === 1) {
      const html = resolve(args[0]);
      const options = readOptions(opt.options);
      const r = await renderVideo({ html, options, out: resolve(opt.out ?? join(dirname(html), "video.mp4")), scale: opt.scale === "2" ? 2 : 1, progress: opt.progress, signal: ac.signal }, musicBed(options, opt));
      process.stdout.write(`${JSON.stringify(r)}\n`); // one line: the app parses the last line
    } else if (cmd === "frames" && args.length === 3) {
      const times = args[2].split(",").map(Number).filter((t) => Number.isFinite(t));
      if (!times.length) throw new Error("frames: give times in seconds, e.g. 0.5,3,7.2");
      const r = await renderFrames(args[0], resolve(args[1]), times, readOptions(opt.options));
      for (const w of r.warnings) process.stderr.write(`warning: ${w}\n`);
      print({ duration: r.duration, frames: r.files, warnings: r.warnings });
    } else if (cmd === "timeline" && args.length === 1) {
      print(await probeTimeline(args[0], DEFAULT_OPTIONS));
    } else throw new Error(USAGE);
    code = 0;
  } catch (e) {
    const msg = ac.signal.aborted ? "render cancelled" : e instanceof Error ? e.message : String(e);
    process.stderr.write(msg.startsWith("usage:") ? `${msg}\n` : `replix-render: error: ${msg}\n`);
  }
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* it's in tmp */
  }
  app.exit(code);
}
