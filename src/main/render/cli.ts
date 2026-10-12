// Headless render CLI: `<electron> <app> --replix-render <cmd> …`.
//   video <index.html> [--options options.json] [--out video.mp4] [--progress p.jsonl]
//       writes video.mp4 + thumb.jpg + frame.jpg + timeline.json; prints {"video","thumb","frame","timeline","duration","caption"}
//   frames <index.html> <outDir> <t1,t2,…> [--options options.json] [--format 9:16]
//       composed PNG stills (letterbox, zoom, captions) at those times
//   timeline <index.html>
//       prints the timeline JSON plus `warnings` (short caption holds, never finished, page errors, …)
import { app } from "electron";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Options, VideoFormat } from "@shared/types";
import { checkOptions, DEFAULT_OPTIONS, FORMATS } from "@shared/options";
import { probeTimeline, renderFrames, renderVideo } from "./index";

export const isRenderMode = (argv: string[]) => argv.includes("--replix-render");

const USAGE = `usage: --replix-render video <index.html> [--options options.json] [--out video.mp4] [--progress progress.jsonl]
       --replix-render frames <index.html> <outDir> <t1,t2,...> [--options options.json] [--format 16:9|9:16|1:1]
       --replix-render timeline <index.html>`;

function parse(argv: string[]) {
  const rest = argv.slice(argv.indexOf("--replix-render") + 1);
  const pos: string[] = [];
  const opt: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (["--options", "--out", "--progress", "--format"].includes(a)) opt[a.slice(2)] = rest[++i] ?? "";
    else if (!a.startsWith("--")) pos.push(a); // other --switches are Chromium's (e.g. --no-sandbox)
  }
  return { cmd: pos[0], args: pos.slice(1), opt };
}

function readOptions(file: string | undefined, format: string | undefined): Options {
  let o: Options = { ...DEFAULT_OPTIONS };
  if (file) {
    try {
      o = checkOptions(JSON.parse(readFileSync(file, "utf8")));
    } catch (e) {
      throw new Error(`${file}: ${(e as Error).message}`);
    }
  }
  if (format !== undefined) {
    if (!FORMATS.includes(format as VideoFormat)) throw new Error(`--format must be ${FORMATS.join(", ")} (got "${format}")`);
    o.format = format as VideoFormat;
  }
  return o;
}

export async function runRenderCli(argv: string[]): Promise<void> {
  // Before ready: own throwaway profile, software rendering at 1x, exact sRGB, quiet logs.
  const profile = mkdtempSync(join(tmpdir(), "replix-render-"));
  app.setPath("userData", profile);
  app.commandLine.appendSwitch("force-device-scale-factor", "1");
  app.commandLine.appendSwitch("force-color-profile", "srgb");
  app.commandLine.appendSwitch("log-level", "3");
  // Repeatable frames: animations stay on the main thread (the virtual clock drives them) and every
  // raster redraws whole tiles. Without these, two renders differ by 1-2 levels in a few frames.
  app.commandLine.appendSwitch("disable-threaded-animation");
  app.commandLine.appendSwitch("disable-partial-raster");
  // GPU raster is ~2x faster for 9:16 (large scaled layers); REPLIX_RENDER_SOFTWARE=1 forces software.
  if (process.env.REPLIX_RENDER_SOFTWARE) app.disableHardwareAcceleration();
  app.on("window-all-closed", () => {}); // keep running between windows
  const ac = new AbortController();
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => ac.abort());

  let code = 1;
  try {
    const { cmd, args, opt } = parse(argv);
    await app.whenReady();
    app.dock?.hide();
    const print = (v: unknown) => process.stdout.write(`${JSON.stringify(v, null, 2)}\n`);
    if (cmd === "video" && args.length === 1) {
      const html = resolve(args[0]);
      const r = await renderVideo({ html, options: readOptions(opt.options, undefined), out: resolve(opt.out ?? join(dirname(html), "video.mp4")), progress: opt.progress, signal: ac.signal });
      process.stdout.write(`${JSON.stringify(r)}\n`); // one line: the app parses the last line
    } else if (cmd === "frames" && args.length === 3) {
      const times = args[2].split(",").map(Number).filter((t) => Number.isFinite(t));
      if (!times.length) throw new Error("frames: give times in seconds, e.g. 0.5,3,7.2");
      const r = await renderFrames(args[0], resolve(args[1]), times, readOptions(opt.options, opt.format));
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
    /* Chromium may still hold it (Windows); it's in tmp */
  }
  app.exit(code);
}
