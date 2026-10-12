// OWNER: render engine agent. Headless render CLI: `<electron> <app> --replix-render <cmd> …`.
//   snapshot <view.html> <out.png> <out.targets.json>          prints the targets JSON
//   film <film.json> [--format 9:16] [--out x.mp4] [--thumb x.jpg] [--progress p.jsonl]
//                                                              prints {"video","thumb","duration"}
//   frames <film.json> <outDir> <t1,t2,…> [--format 9:16]      PNG frames at those times (cheap check)
import { app } from "electron";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { VideoFormat } from "@shared/types";
import { renderFilm, renderFrames, snapshotView } from "./index";

export const isRenderMode = (argv: string[]) => argv.includes("--replix-render");

const USAGE = `usage: --replix-render snapshot <view.html> <out.png> <out.targets.json>
       --replix-render film <film.json> [--format 16:9|9:16|1:1] [--out video.mp4] [--thumb thumb.jpg] [--progress progress.jsonl]
       --replix-render frames <film.json> <outDir> <t1,t2,...> [--format 16:9|9:16|1:1]`;

function parse(argv: string[]) {
  const rest = argv.slice(argv.indexOf("--replix-render") + 1);
  const pos: string[] = [];
  const opt: Record<string, string> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (["--format", "--out", "--thumb", "--progress"].includes(a)) opt[a.slice(2)] = rest[++i] ?? "";
    else if (!a.startsWith("--")) pos.push(a); // other --switches are Chromium's (e.g. --no-sandbox)
  }
  const format = opt.format as VideoFormat | undefined;
  if (format && !["16:9", "9:16", "1:1"].includes(format)) throw new Error(`--format must be 16:9, 9:16 or 1:1 (got "${format}")`);
  return { cmd: pos[0], args: pos.slice(1), opt, format };
}

export async function runRenderCli(argv: string[]): Promise<void> {
  // Before ready: own throwaway profile, software rendering at 1x, exact sRGB, quiet logs.
  const profile = mkdtempSync(join(tmpdir(), "replix-render-"));
  app.setPath("userData", profile);
  app.commandLine.appendSwitch("force-device-scale-factor", "1");
  app.commandLine.appendSwitch("force-color-profile", "srgb");
  app.commandLine.appendSwitch("log-level", "3");
  // GPU raster is ~2x faster for 9:16 (large scaled layers); REPLIX_RENDER_SOFTWARE=1 forces software.
  if (process.env.REPLIX_RENDER_SOFTWARE) app.disableHardwareAcceleration();
  app.on("window-all-closed", () => {}); // keep running between windows
  const ac = new AbortController();
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => ac.abort());

  let code = 1;
  try {
    const { cmd, args, opt, format } = parse(argv);
    await app.whenReady();
    app.dock?.hide();
    if (cmd === "snapshot" && args.length === 3) {
      const boxes = await snapshotView(readFileSync(args[0], "utf8"), resolve(args[1]), resolve(args[2]));
      process.stdout.write(`${JSON.stringify(boxes, null, 2)}\n`);
    } else if (cmd === "film" && args.length === 1) {
      const r = await renderFilm({ film: args[0], format, out: opt.out, thumb: opt.thumb, progress: opt.progress, signal: ac.signal });
      process.stdout.write(`${JSON.stringify(r)}\n`);
    } else if (cmd === "frames" && args.length === 3) {
      const times = args[2].split(",").map(Number).filter((t) => Number.isFinite(t));
      if (!times.length) throw new Error("frames: give times in seconds, e.g. 0.5,3,7.2");
      const r = await renderFrames(args[0], resolve(args[1]), times, format);
      for (const w of r.warnings) process.stderr.write(`warning: ${w}\n`);
      process.stdout.write(`${JSON.stringify({ duration: r.duration, frames: r.files, warnings: r.warnings }, null, 2)}\n`);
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
