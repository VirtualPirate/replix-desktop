#!/usr/bin/env node
// Cuts a reference video into what the analysts read:  node prep.mjs <ffmpeg> <reference> <refDir>
// Writes into <refDir> (work whose output already exists is skipped, so a second run resumes):
//   info.txt           name | duration | size | fps | audio
//   fps.txt            the frame rate the frames are cut at (the video's, at most 60)
//   frames/f_NNNN.jpg  every frame, 960 wide; frame n is at t = (n-1)/fps s
//   sheets/s_NN.jpg    contact sheets: 2 fps, 6×3 tiles 480 wide; sheet k covers 9(k-1)…9k s
//   scenes.txt         hard cuts: the time of each frame with a scene score > 0.25 (empty for continuous motion)
//   energy.txt         "frame time energy": frame n's mean abs luma difference to frame n-1 (at 480×270)
//   colors.txt         once a second, the frame averaged down to 16×9 blocks, as hex
//   audio.txt          levels every 0.1 s (all, low, mid, high band, peak), integrated loudness, onsets
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const [ffmpeg, ref, dir] = process.argv.slice(2);
if (!dir) {
  console.error("usage: node prep.mjs <ffmpeg> <reference video> <refDir>");
  process.exit(1);
}
const fail = (msg) => {
  console.error(`prep: ${msg}`);
  process.exit(1);
};
process.setUncaughtExceptionCaptureCallback((e) => fail(e.message));
if (!existsSync(ref) || !statSync(ref).isFile()) fail(`Couldn't read that file as a video: ${ref} is not there.`);

/** Runs ffmpeg (no shell) and resolves with its exit code, stdout (bytes) and stderr (text). */
function run(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, ["-hide_banner", "-nostdin", "-nostats", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    const out = [];
    let err = "";
    p.stdout.on("data", (b) => out.push(b));
    p.stderr.on("data", (b) => (err += b));
    p.on("error", (e) => reject(new Error(`can't run ffmpeg (${ffmpeg}): ${e.message}`)));
    p.on("close", (code) => resolve({ code, out: Buffer.concat(out), err }));
  });
}
async function ok(args) {
  const r = await run(args);
  if (r.code !== 0) throw new Error(`ffmpeg ${args.join(" ")}\n${r.err.trim().split("\n").slice(-5).join("\n")}`);
  return r;
}
/** Writes a file whole or not at all: an interrupted run leaves no half file to be skipped next time. */
function put(name, text) {
  writeFileSync(join(dir, name + ".tmp"), text);
  renameSync(join(dir, name + ".tmp"), join(dir, name));
}
const has = (name) => existsSync(join(dir, name));

mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.endsWith(".tmp")) rmSync(join(dir, f), { recursive: true, force: true });

// ---- probe: `ffmpeg -i` with no output exits 1; its header says what the file is
const { err: head } = await run(["-i", ref]);
const dur = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(head);
const vline = /Stream #[^\n]*Video:[^\n]*/.exec(head)?.[0] ?? "";
const size = /, (\d{2,5})x(\d{2,5})[ ,\]]/.exec(vline);
const rate = /(\d+(?:\.\d+)?) fps/.exec(vline) ?? /(\d+(?:\.\d+)?) tbr/.exec(vline);
if (!dur || !size || !rate) fail("Couldn't read that file as a video.");
const duration = +dur[1] * 3600 + +dur[2] * 60 + +dur[3];
let [w, h] = [+size[1], +size[2]];
if (/rotation of -?90/.test(head)) [w, h] = [h, w]; // ffmpeg turns the frames upright as it decodes
const fps = Math.min(+rate[1], 60);
const audio = /Stream #[^\n]*Audio:/.test(head);
put("fps.txt", `${fps}\n`);

// ---- frames and sheets (into a .tmp folder, renamed when whole)
async function images(name, vf, pattern) {
  if (has(name)) return;
  mkdirSync(join(dir, name + ".tmp"));
  await ok(["-v", "error", "-i", ref, "-an", "-vf", vf, "-q:v", "3", join(dir, name + ".tmp", pattern)]);
  renameSync(join(dir, name + ".tmp"), join(dir, name));
}
await images("frames", `fps=${fps},scale=960:-2`, "f_%04d.jpg");
await images("sheets", "fps=2,scale=480:-2,tile=6x3", "s_%02d.jpg");

// ---- hard cuts: showinfo logs the frames select lets through
if (!has("scenes.txt")) {
  const { err } = await ok(["-v", "info", "-i", ref, "-an", "-vf", "select='gt(scene,0.25)',showinfo", "-f", "null", "-"]);
  const cuts = [...err.matchAll(/Parsed_showinfo[^\n]*pts_time:\s*([\d.]+)/g)].map((m) => (+m[1]).toFixed(3));
  put("scenes.txt", cuts.map((t) => t + "\n").join(""));
}

// ---- motion energy: blend k is the difference of frames k and k+1
if (!has("energy.txt")) {
  const { out } = await ok(["-v", "error", "-i", ref, "-an", "-vf",
    `fps=${fps},scale=480:270,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`,
    "-f", "null", "-"]);
  const ys = [...out.toString().matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1]);
  put("energy.txt", "# frame time energy (frame n's mean abs luma difference to frame n-1, 0–255)\n" +
    ys.map((y, k) => `${k + 2} ${((k + 1) / fps).toFixed(3)} ${y.toFixed(2)}\n`).join(""));
}

// ---- colours: 16×9 block averages once a second (backgrounds and big fills; thin type averages away)
if (!has("colors.txt")) {
  const { out } = await ok(["-v", "error", "-i", ref, "-an", "-vf", "fps=1,scale=16:9:flags=area,format=rgb24", "-f", "rawvideo", "-"]);
  const hex = (i) => [...out.subarray(i, i + 3)].map((b) => b.toString(16).padStart(2, "0")).join("");
  let text = "# Once a second, the frame averaged down to 16×9 blocks: 9 rows of 16 hex colours, top to bottom.\n";
  for (let f = 0; (f + 1) * 432 <= out.length; f++) {
    text += `t=${f}\n`;
    for (let r = 0; r < 9; r++) text += Array.from({ length: 16 }, (_, c) => hex(f * 432 + (r * 16 + c) * 3)).join(" ") + "\n";
  }
  put("colors.txt", text);
}

// ---- audio: levels per 0.1 s in four bands, loudness, onsets
if (!has("audio.txt")) {
  if (!audio) put("audio.txt", "no audio track\n");
  else {
    const level = async (band) => {
      const { out } = await ok(["-v", "error", "-i", ref, "-vn", "-af",
        `${band}aresample=22050,asetnsamples=n=2205:p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level+Peak_level,ametadata=print:file=-`,
        "-f", "null", "-"]);
      const rows = [];
      for (const l of out.toString().split("\n")) {
        const v = /Overall\.(RMS|Peak)_level=(\S+)/.exec(l);
        if (/^frame:/.test(l)) rows.push({ rms: -99, peak: -99 });
        else if (v && rows.length) rows.at(-1)[v[1] === "RMS" ? "rms" : "peak"] = Math.max(-99, Number.isFinite(+v[2]) ? +v[2] : -99);
      }
      return rows;
    };
    const [all, low, mid, high, lufs] = await Promise.all([
      level(""), level("lowpass=f=250,"), level("highpass=f=250,lowpass=f=4000,"), level("highpass=f=4000,"),
      ok(["-v", "info", "-i", ref, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"])
        .then((r) => [...r.err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1] ?? "?"),
    ]);
    const bands = { low, mid, high };
    const db = (x) => x.toFixed(1);
    let text = `# Audio of ${basename(ref)}: ${duration.toFixed(2)} s, integrated loudness ${lufs} LUFS.\n` +
      "# Levels every 0.1 s in dBFS (-99 = silence): t, all (RMS), low <250 Hz, mid 250 Hz–4 kHz, high >4 kHz, peak.\n" +
      "# Onsets are listed at the end.\n";
    all.forEach((a, i) => (text += `${(i / 10).toFixed(1)} ${db(a.rms)} ${db(low[i]?.rms ?? -99)} ${db(mid[i]?.rms ?? -99)} ${db(high[i]?.rms ?? -99)} ${db(a.peak)}\n`));
    // ponytail: onsets are level jumps on a 0.1 s grid (a hit lands within ±0.1 s; no BPM); spectral flux if that is too coarse
    const rise = (rows, i) => !rows[i] ? -Infinity : rows[i].rms -(rows.slice(Math.max(0, i - 3), i).reduce((s, r) => s + r.rms, 0) / Math.min(3, i));
    text += "# Onsets: the level jumps >= 6 dB over the previous 0.3 s. t, jump dB, then low, mid, high and peak at that moment.\n";
    let last = -1;
    for (let i = 1; i < all.length; i++) {
      const j = rise(all, i);
      if (j < 6 || all[i].rms < -50 || i - last < 2) continue;
      last = i;
      const lv = Object.values(bands).map((rows) => `${db(rows[i]?.rms ?? -99)}`).join(" ");
      text += `onset ${(i / 10).toFixed(1)} +${db(j)} ${lv} ${db(all[i].peak)}\n`;
    }
    put("audio.txt", text);
  }
}

const count = (d) => (has(d) ? readdirSync(join(dir, d)).length : 0);
const info = `${basename(ref)} | ${duration.toFixed(2)} s | ${w}x${h} | ${fps} fps | audio: ${audio ? "yes" : "no"} | frames: ${count("frames")} | sheets: ${count("sheets")}`;
put("info.txt", info + "\n");
console.log(info);
