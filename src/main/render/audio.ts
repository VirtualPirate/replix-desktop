// The video's audio track: the voice (Kokoro TTS, one clip per caption), a music bed (bundled, or one of the
// user's tracks), click sounds and the sound effects a page cues (SFX). Mixed with ffmpeg.
//
// TTS: kokoro-js (Kokoro-82M, ONNX q8) runs in this process (render mode). The model (~90 MB) ships
// in resources/models (scripts/fetch-model.mjs) and is never downloaded; synthesized clips are cached
// by text+voice in a cache shared by every Replix process (cacheDir()/tts).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import type { Music, Sfx, Timeline, Voice } from "@shared/types";
import { modelsDir, musicDir, voiceSamplesDir } from "../paths";
import { ffmpegPath, runFfmpeg } from "./ffmpeg";

/** A voice clip placed on the timeline. `avail` = seconds it may last (sped up / trimmed past that). */
export type Clip = { file: string; start: number; avail: number };

/** Replix voice → Kokoro voice. Two female (US, UK), two male. The package keeps only these voice files
 *  (package.json build.files, kokoro-js/voices): add a voice there too. */
const VOICES: Record<Exclude<Voice, "off">, string> = { ava: "af_heart", maya: "bf_emma", leo: "am_michael", sam: "am_fenrir" };
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const MAX_TEMPO = 1.35;

/**
 * Bundled beds (resources/music, see its LICENSES.md). Thirteen licensed tracks; `calm-drive` and `pulse`
 * are pre-rendered variants of two of them (seek + tempo/EQ already baked into the mp3).
 * `lufs`: integrated loudness of the first 120 s (ffmpeg ebur128); measure again when a file changes, and copy it to
 * TRACKS in src/shared/options.ts (the Audio tab's preview level).
 */
type Bundled = Exclude<Music, "off" | `u-${string}`>;
const TRACKS: Record<Bundled, { file: string; lufs: number }> = {
  "soft-focus": { file: "paulyudin-background-background-music-574010.mp3", lufs: -11.5 },
  "calm-drive": { file: "calm-drive.mp3", lufs: -11.7 },
  "bright-start": { file: "kornevmusic-upbeat-happy-corporate-487426.mp3", lufs: -11.6 },
  pulse: { file: "pulse.mp3", lufs: -10.1 },
  "advertising-marketing": { file: "atlasaudio-advertising-marketing-617541.mp3", lufs: -8.7 },
  presentation: { file: "starostin-presentation-presentation-music-590418.mp3", lufs: -7.8 },
  inspiration: { file: "atlasaudio-inspiration-corporate-613522.mp3", lufs: -12.5 },
  "corporate-time": { file: "folk_tales-corporate-time-566525.mp3", lufs: -10.9 },
  technology: { file: "bombinsound-technology-tech-technology-499582.mp3", lufs: -11.8 },
  "digital-technology": { file: "atlasaudio-digital-technology-617560.mp3", lufs: -10.2 },
  "corporate-ambient": { file: "atlasaudio-corporate-ambient-625699.mp3", lufs: -16.1 },
  "medical-tech": { file: "kulakovka-medical-tech-618594.mp3", lufs: -11.8 },
  traveling: { file: "bombinsound-advertising-traveling-571352.mp3", lufs: -8.1 },
  "down-under": { file: "bombinsound-promo-advertising-music-down-under-588369.mp3", lufs: -10.3 },
  interview: { file: "kulakovka-inspiring-interview-614874.mp3", lufs: -13.2 },
};

/** The bundled file the Audio tab previews (rx-file://sample/<kind>/<id>): a voice's clip
 *  (resources/voice-samples) or a track. Null for an unknown kind or id. */
export function sampleFile(kind: string, id: string): string | null {
  if (kind === "voice" && Object.hasOwn(VOICES, id)) return join(voiceSamplesDir(), `${id}.mp3`);
  if (kind === "music" && Object.hasOwn(TRACKS, id)) return join(musicDir(), TRACKS[id as Bundled].file);
  return null;
}

/** A music bed: the file and its integrated loudness (LUFS), which levels it in the mix. */
export type MusicBed = { file: string; lufs: number };

/** A bundled track's bed. A user track's comes from the app (render CLI --music, --music-lufs). */
export const bundledMusic = (id: Bundled): MusicBed => ({ file: join(musicDir(), TRACKS[id].file), lufs: TRACKS[id].lufs });

/** Cache shared by the app and render-mode processes (their userData differ). */
const cacheDir = () =>
  process.platform === "darwin" ? join(homedir(), "Library", "Caches", "replix") : join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "replix");

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

/* ---------------- TTS ---------------- */

type Kokoro = { generate(text: string, o: { voice: string }): Promise<{ save(path: string): Promise<void> }> };
let model: Promise<Kokoro> | null = null;

function kokoro() {
  model ??= (async () => {
    // require (not import) so kokoro-js and this file share one @huggingface/transformers instance.
    const req = createRequire(__filename);
    const tr = req("@huggingface/transformers");
    // Only the bundled copy: no download, and no file cache (it is read before local files).
    Object.assign(tr.env, { localModelPath: modelsDir(), allowRemoteModels: false, useFSCache: false });
    return req("kokoro-js").KokoroTTS.from_pretrained(MODEL, { dtype: "q8", device: "cpu" });
  })();
  model.catch(() => (model = null));
  return model;
}

/** Speaks `text` with a Replix voice at 1×; returns a cached wav. */
async function speak(text: string, voice: Exclude<Voice, "off">): Promise<string> {
  const id = VOICES[voice];
  const dir = join(cacheDir(), "tts");
  const file = join(dir, `${sha1(`${MODEL}|q8|${id}|1|${text}`)}.wav`);
  if (existsSync(file)) return file;
  // One caption is a sentence or two: well under Kokoro's 510-token input.
  const audio = await (await kokoro()).generate(text, { voice: id });
  mkdirSync(dir, { recursive: true });
  await audio.save(`${file}.tmp`);
  renameSync(`${file}.tmp`, file);
  return file;
}

/** One clip per caption, at its start; it may run until the next caption starts. Start it early:
 *  it runs while frames render. */
export async function prepareVoice(captions: Timeline["captions"], voice: Voice, duration: number): Promise<Clip[]> {
  if (voice === "off") return [];
  const clips: Clip[] = [];
  for (const [i, c] of captions.entries()) {
    const text = c.text.trim();
    if (!text || c.start >= duration) continue;
    const next = Math.min(captions[i + 1]?.start ?? duration, duration);
    clips.push({ file: await speak(text, voice), start: c.start, avail: Math.max(0.5, next - c.start) });
  }
  return clips;
}

/** Seconds of a wav with a 44-byte header (Kokoro's float32 or older 16-bit cache files): data bytes / byte rate. */
function wavSeconds(file: string): number {
  const b = readFileSync(file);
  return (b.length - 44) / b.readUInt32LE(28);
}

/* ---------------- mix ---------------- */

const EBUR128 = (file: string) => ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"];

/** The integrated loudness in ebur128's summary (ffmpeg's stderr); null when silent (≤ -70) or missing. */
function loudness(stderr: string): number | null {
  const m = /Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+) LUFS/.exec(stderr);
  const v = m ? parseFloat(m[1]) : NaN;
  return Number.isFinite(v) && v > -70 ? v : null;
}

/** Integrated loudness via ffmpeg's ebur128 summary (stderr). */
const lufs = (file: string) => loudness(spawnSync(ffmpegPath(), EBUR128(file), { encoding: "utf8", maxBuffer: 1 << 24 }).stderr ?? "");

/** A file the user adds: its length and loudness in one async ffmpeg run (the app process: never spawnSync). Null when
 *  ffmpeg can't read it, it has no duration or it is silent. */
export function probeAudio(file: string): Promise<{ duration: number; lufs: number } | null> {
  return new Promise((done) => {
    const p = spawn(ffmpegPath(), EBUR128(file), { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    // `Duration:` is in the header, the summary at the end: keep both ends of a long log (a damaged file's errors).
    let head = "";
    let tail = "";
    p.stderr.on("data", (d) => {
      if (head.length < 1 << 16) head += d;
      tail = (tail + d).slice(-(1 << 16));
    });
    p.on("error", () => done(null));
    p.on("close", (code) => {
      const m = /Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(head);
      const duration = m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
      const l = loudness(tail);
      done(code === 0 && duration > 0 && l !== null ? { duration, lufs: l } : null);
    });
  });
}

/** A sound, synthesized once with ffmpeg (no samples to license) and cached: the ffmpeg input and filter args. */
type Synth = { args: string[]; gain: number; lead?: number };
const tone = (expr: string, d: number, af: string): string[] => ["-f", "lavfi", "-i", `aevalsrc='${expr}':s=48000:d=${d}`, "-af", af];
const CLICK: Synth = {
  gain: -6,
  args: tone("0.5*exp(-t*170)*sin(2*PI*1250*t)+0.22*exp(-t*650)*sin(2*PI*3200*t)+0.12*exp(-t*900)*(2*random(0)-1)", 0.09, "afade=t=in:d=0.002,highpass=f=250,afade=t=out:st=0.06:d=0.03"),
};
// A band-pass swept 0.5 → 9 kHz over 0.28 s, in 10 ms steps.
const sweep = Array.from({ length: 31 }, (_, i) => `${(i / 100).toFixed(2)} bandpass@bp f ${Math.round(500 * 18 ** Math.min(1, i / 28))}`).join(";");
const sparkle = [[0, 4700, 0.3, 0.35], [0.04, 9150, 0.18, 0.2], [0.08, 11290, 0.22, 0.25], [0.13, 8460, 0.25, 0.18], [0.19, 6400, 0.4, 0.15], [0.26, 10390, 0.45, 0.16], [0.33, 9010, 0.4, 0.14], [0.42, 5980, 0.3, 0.12]]
  .map(([at, f, tau, a]) => `${a}*gte(t,${at})*sin(2*PI*${f}*(t-${at}))*exp(-(t-${at})/${tau})`)
  .concat("0.10*gte(t,0.30)*lt(t,0.70)*sin(2*PI*(9000*(t-0.30)+720*(1-exp(-(t-0.30)/0.12))))*exp(-(t-0.30)/0.2)")
  .join("+");
// `body` (in T, the time since t0) starting at t0.
const at = (t0: number, body: string) => `gte(t,${t0})*(${body.replaceAll("T", `(t-${t0})`)})`;
// The spotlight style's signature: eight ticks rising 4.5 dB each (5.6/11.1/15.2 kHz), a snap at 0.36 s, three falling pings.
const glint = [
  ...Array.from({ length: 8 }, (_, k) => at(+(0.045 * k).toFixed(3), `${(0.5 * 10 ** ((-32 + 4.5 * k) / 20)).toFixed(4)}*min(1,T/0.003)*exp(-T/0.012)*(sin(2*PI*5555*T)+0.8*sin(2*PI*11086*T)+0.4*sin(2*PI*15188*T))`)),
  at(0.36, "sin(2*PI*13195*T)*(0.75*exp(-T/0.015)+0.25*exp(-T/0.08))+sin(2*PI*4477*T)*(0.25*exp(-T/0.02)+0.06*exp(-T/0.15))+0.4*exp(-T/0.0015)*(2*random(0)-1)"),
  ...[[0.44, 14672, 19711, 0.9], [0.515, 13922, 18680, 0.75], [0.595, 13688, 18398, 0.6]].map(([t0, a, b, g]) =>
    at(t0, `${g}*(sin(2*PI*${a}*T)+0.35*sin(2*PI*${b}*T))*min(1,T/0.004)*exp(-T/0.02)`)),
  "0.015*gte(t,0.36)*min(1,(t-0.36)/0.08)*exp(-max(0,t-0.44)/0.10)*(2*random(1)-1)",
].join("+");
// Half a second of typing: six low thocks (600 → 55 Hz in ~40 ms), 90 ms apart. Cued every 0.5 s while text types.
const keys = [0, 0.09, 0.18, 0.27, 0.36, 0.45]
  .map((t0, i) => at(t0, `${[0.9, 0.75, 0.85, 0.7, 0.8, 0.72][i]}*sin(2*PI*(55*T+545*0.012*(1-exp(-T/0.012))))*exp(-T/0.03)+0.05*exp(-T/0.0015)*(2*random(0)-1)`))
  .join("+");
// Half a second of a counter ticking: six chirps gliding up 150 → 900 Hz, 85 ms apart. Cued every 0.5 s while it counts.
const counts = [0, 0.085, 0.17, 0.255, 0.34, 0.425]
  .map((t0) => at(t0, "sin(2*PI*if(lt(T,0.1),150*0.1/log(6)*(pow(6,T/0.1)-1),150*0.1/log(6)*5+900*(T-0.1)))*min(1,T/0.004)*exp(-T/0.03)"))
  .join("+");
// A 1.9 s build into a cut (the neon style): a band-pass on white noise rising 0.4 → 9 kHz in 50 ms steps.
const rise = Array.from({ length: 39 }, (_, i) => `${(i * 0.05).toFixed(2)} bandpass@bp f ${Math.round(400 * 22.5 ** Math.min(1, (i * 0.05) / 1.85))}`).join(";");
// The aurora style's typing: nine bright ticks (0.7 ms noise, 9.4 / 12.3 kHz pings, a 3.6 kHz body), 31–93 ms apart, spread
// over 18 dB. Cued every 0.5 s while text types.
const typed = [[0, 0.28], [0.04, 0.63], [0.133, 0.5], [0.195, 0.18], [0.236, 0.15], [0.267, 1], [0.321, 0.25], [0.358, 0.13], [0.419, 0.22]]
  .map(([t0, g], k) => at(t0, `${g}*(0.8*(2*random(${k})-1)*exp(-T/0.0007)+0.6*sin(2*PI*9400*T)*exp(-T/0.0012)+0.35*sin(2*PI*12300*T)*exp(-T/0.0009)+0.15*sin(2*PI*3600*T)*exp(-T/0.003))`))
  .join("+");
// The airy style's payoff: 16 unsynced "clappers" (12 ms noise bursts, periods 0.17–0.31 s) for 2.4 s.
const claps = Array.from({ length: 16 }, (_, k) => `exp(-mod(t+${((0.061 * k * k) % 0.25).toFixed(3)},${(0.17 + 0.0093 * k).toFixed(4)})/0.012)*(2*random(${k})-1)`).join("+");
/**
 * The sound effects a page can cue (`window.__timeline.sfx`), modelled on a launch ad's: high, short and quiet, so they
 * sit above the music rather than over it. `gain`: dB in the mix (music alone is -18 LUFS); `lead`: seconds from the
 * file's start to its peak, which lands on the cue.
 */
export const SFX: Record<Sfx, Synth> = {
  // A word lands: 7–15 kHz noise with an 8 kHz band, 0.26 s.
  swish: {
    gain: -17,
    args: ["-f", "lavfi", "-i", "anoisesrc=d=0.26:c=white:r=48000:a=0.9:s=11", "-filter_complex",
      "[0]asplit[a][b];[a]highpass=f=7000,highpass=f=7000,highpass=f=7000,lowpass=f=15000,afade=t=in:d=0.004,afade=t=out:st=0.07:d=0.13:curve=exp[hi];" +
      "[b]bandpass=f=8200:width_type=h:w=1800,highpass=f=5500,highpass=f=5500,afade=t=in:d=0.010,afade=t=out:st=0.04:d=0.22:curve=exp,volume=3[mid];" +
      "[hi][mid]amix=inputs=2:normalize=0,volume=-3dB,alimiter=limit=0.7:level=false"],
  },
  // A whip or a big move: pink noise swelling through the sweep, peak at 0.29 s.
  whoosh: {
    gain: -13,
    lead: 0.29,
    args: ["-f", "lavfi", "-i", "anoisesrc=d=0.36:c=pink:r=48000:a=1:s=5", "-af",
      `asendcmd=c='${sweep}',bandpass@bp=f=500:width_type=q:w=1.2,highpass=f=300,afade=t=in:d=0.28:curve=exp,afade=t=out:st=0.29:d=0.07,volume=12dB,alimiter=limit=0.7:level=false`],
  },
  // Something small pops in: a tone gliding 1.4 → 0.6 kHz.
  pop: { gain: -18, args: tone("0.6*sin(2*PI*(600*t+16*(1-exp(-t/0.02))))*exp(-t/0.025)", 0.12, "afade=t=in:d=0.001,highpass=f=200") },
  // A button press: four short partials and a tick.
  press: {
    gain: -17,
    args: tone("(0.30*sin(2*PI*1700*t)+0.22*sin(2*PI*2200*t)+0.16*sin(2*PI*2900*t)+0.12*sin(2*PI*4100*t))*exp(-t/0.035)+0.25*exp(-t/0.0015)*(2*random(0)-1)", 0.12, "afade=t=in:d=0.001,highpass=f=300,afade=t=out:st=0.09:d=0.03"),
  },
  // Success: a bell (2681 + 7063 + 12100 Hz).
  chime: { gain: -21, args: tone("0.45*sin(2*PI*2681*t)*exp(-t/0.40)+0.20*sin(2*PI*7063*t)*exp(-t/0.06)+0.08*sin(2*PI*12100*t)*exp(-t/0.05)", 1.4, "afade=t=in:d=0.002,afade=t=out:st=1.1:d=0.3") },
  // A magic moment: eight high tings and a falling glissando, with an echo.
  sparkle: { gain: -16, args: tone(sparkle, 1.3, "highpass=f=3500,aecho=0.8:0.6:45|83:0.35|0.22,afade=t=in:d=0.003,afade=t=out:st=1.0:d=0.3,volume=-2dB") },
  // One sparkle lands: a 10.55 kHz ring.
  ting: {
    gain: -18,
    args: tone("0.35*sin(2*PI*10550*t)*exp(-t/0.16)+0.15*sin(2*PI*9012*t)*exp(-t/0.14)+0.10*sin(2*PI*5717*t)*exp(-t/0.12)+0.10*sin(2*PI*8215*t)*exp(-t/0.10)+0.2*exp(-t/0.004)*(2*random(0)-1)", 0.6, "highpass=f=3000,afade=t=in:d=0.002,afade=t=out:st=0.45:d=0.15"),
  },
  // Something comes into place (the spotlight style): high ticks winding up to a snap, then pings; peak at 0.36 s.
  glint: { gain: -4, lead: 0.36, args: tone(glint, 0.72, "highpass=f=3500,afade=t=in:d=0.002,afade=t=out:st=0.70:d=0.02,volume=-6dB") },
  key: { gain: -8, args: tone(keys, 0.53, "afade=t=in:d=0.001,highpass=f=30,afade=t=out:st=0.51:d=0.02") },
  count: { gain: -6, args: tone(counts, 0.54, "highpass=f=80,afade=t=out:st=0.52:d=0.02,volume=-1dB") },
  // The hit a hard cut lands on (the neon style): a kick gliding 160 → 50 Hz into a short sub, a pitched snare body
  // (800 → 275 Hz) and a noise snap.
  impact: {
    gain: -8,
    args: tone(
      "0.80*sin(2*PI*(50*t+3.3*(1-exp(-t/0.03))))*exp(-t/0.22)+0.30*sin(2*PI*(275*t+4.2*(1-exp(-t/0.008))))*exp(-t/0.07)+0.12*sin(2*PI*(550*t+4.2*(1-exp(-t/0.008))))*exp(-t/0.05)+0.45*(2*random(0)-1)*exp(-t/0.006)+0.12*(2*random(1)-1)*exp(-t/0.12)",
      0.8,
      "afade=t=in:d=0.001,lowpass=f=14000,afade=t=out:st=0.65:d=0.15,alimiter=limit=0.8:level=false",
    ),
  },
  // The build into it: rising filtered noise and a sine gliding 2.5 → 5.8 kHz, ending on the cue.
  riser: {
    gain: -9,
    lead: 1.9,
    args: ["-f", "lavfi", "-i", "anoisesrc=d=1.9:c=white:r=48000:a=0.9:s=7", "-f", "lavfi", "-i", "aevalsrc='0.12*sin(2*PI*2500*1.9/log(2.32)*(pow(2.32,t/1.9)-1))':s=48000:d=1.9", "-filter_complex",
      `[0]asendcmd=c='${rise}',bandpass@bp=f=400:width_type=q:w=0.9,highpass=f=200,afade=t=in:d=1.85:curve=exp,volume=10dB[n];[1]afade=t=in:d=1.6:curve=qsin[s];[n][s]amix=inputs=2:normalize=0,afade=t=out:st=1.88:d=0.02,alimiter=limit=0.7:level=false`],
  },
  // The airy style's change of shot: a sub whoomp (≈48 → 43 Hz with a 30 Hz floor) swelling to its peak at 0.5 s.
  boom: {
    gain: -7,
    lead: 0.5,
    args: tone(
      "(0.8*sin(2*PI*(42*t+6*(1-exp(-t/0.3))))+0.35*sin(2*PI*30*t)+0.2*sin(3*PI*(42*t+6*(1-exp(-t/0.3))))+0.08*sin(4*PI*(42*t+6*(1-exp(-t/0.3)))))*if(lt(t,0.5),exp((t-0.5)/0.2),exp(-(t-0.5)/0.22))",
      1.4,
      "afade=t=in:d=0.01,afade=t=out:st=1.25:d=0.15,alimiter=limit=0.9:level=false",
    ),
  },
  // A shape pops into a diagram: 160 ms of noise band-passed to 2.3–4.2 kHz, peak at 70 ms.
  puff: {
    gain: -12,
    lead: 0.07,
    args: ["-f", "lavfi", "-i", "anoisesrc=d=0.16:c=white:r=48000:a=0.9:s=11", "-af",
      "highpass=f=2300,highpass=f=2300,lowpass=f=4200,lowpass=f=4200,lowpass=f=9000,afade=t=in:d=0.07:curve=qsin,afade=t=out:st=0.07:d=0.09:curve=qsin,volume=6dB,alimiter=limit=0.7:level=false"],
  },
  // The payoff: a 2.4 s wash of clapping over pink noise (140 Hz–2.8 kHz).
  cheer: {
    gain: -2,
    args: ["-f", "lavfi", "-i", `aevalsrc='0.2*(${claps})':s=48000:d=2.4`, "-f", "lavfi", "-i", "anoisesrc=d=2.4:c=pink:r=48000:a=0.5:s=3", "-filter_complex",
      "[0]highpass=f=600,lowpass=f=2800,lowpass=f=2800,volume=-2dB[c];[1]highpass=f=140,lowpass=f=2400,lowpass=f=2400,volume=-4dB[n];[c][n]amix=inputs=2:normalize=0,afade=t=in:d=0.35:curve=qsin,afade=t=out:st=1.3:d=1.1:curve=tri,alimiter=limit=0.7:level=false"],
  },
  // The aurora style's sounds, calibrated on its reference (glassy, 8–15 kHz, quiet). A UI state change (a page switches):
  // a 1.5 ms noise click, a 7.9 kHz ring, 12.3 kHz and a 4.6 kHz body; 10 ms.
  snap: {
    gain: -14,
    args: tone("0.8*(2*random(0)-1)*exp(-t/0.0015)+0.6*sin(2*PI*7900*t)*exp(-t/0.002)+0.3*sin(2*PI*12300*t)*exp(-t/0.0012)+0.25*sin(2*PI*4600*t)*exp(-t/0.006)", 0.05, "highpass=f=2000,afade=t=in:d=0.0003,afade=t=out:st=0.04:d=0.01"),
  },
  typing: { gain: -15, args: tone(typed, 0.5, "highpass=f=2500,afade=t=out:st=0.48:d=0.02") },
  // A small element appears (a line, a chip): a glass blip, 9.39 + 15.36 kHz, held 40 ms, gone by 80 ms.
  blip: { gain: -31, args: tone("(0.6*sin(2*PI*9390*t)+0.27*sin(2*PI*15360*t))*min(1,t/0.003)*if(lt(t,0.04),1,exp(-(t-0.04)/0.01))", 0.1, "afade=t=out:st=0.09:d=0.01") },
  // The build into the finale: 3 s of 2.5–14 kHz hiss rising 13 dB, cut dead on the cue (no sweep, no tone).
  hiss: {
    gain: -17,
    lead: 2.95,
    args: tone("0.6*(2*random(0)-1)*pow(10,(-13+13*t/2.95)/20)*min(1,t/0.6)", 2.96, "highpass=f=2500,highpass=f=2500,lowpass=f=14000,afade=t=out:st=2.95:d=0.01"),
  },
  // Something pops in (the sky style's only designed sound): a 2.18 kHz tick and, 42 ms later, a 5.95 kHz tick
  // 8 dB softer, ~5 ms each.
  tick: {
    gain: -15,
    args: tone(
      "0.8*exp(-pow((t-0.0012)/0.0032,2))*sin(2*PI*2175*t)+0.32*exp(-pow((t-0.0442)/0.0028,2))*sin(2*PI*5950*(t-0.043))+0.08*exp(-t/0.0004)*(2*random(0)-1)+0.03*gte(t,0.043)*exp(-(t-0.043)/0.0004)*(2*random(1)-1)",
      0.07,
      "highpass=f=300,afade=t=out:st=0.062:d=0.008",
    ),
  },
};

/** The sound's wav, generated once. Bump the version in the name when its args change. */
async function synthWav(name: string, s: Synth): Promise<string> {
  const file = join(cacheDir(), "sfx", `${name}-v1.wav`);
  if (existsSync(file)) return file;
  mkdirSync(join(cacheDir(), "sfx"), { recursive: true });
  await runFfmpeg([...s.args, "-ac", "1", "-ar", "48000", `${file}.tmp.wav`]);
  renameSync(`${file}.tmp.wav`, file);
  return file;
}

/** Exactly `d` seconds of silence (the length every mix is cut to). */
const silence = (d: number, layout: "mono" | "stereo") => `anullsrc=r=48000:cl=${layout}:d=${d.toFixed(3)},aformat=sample_fmts=fltp`;
const n3 = (v: number) => v.toFixed(3);

/**
 * Mixes voice clips, music, clicks and sound effects into one track for a `duration`-second video.
 * Returns an .m4a in `dir`, or null when the video is silent.
 */
export async function mixAudio(o: {
  dir: string;
  duration: number;
  clips: Clip[];
  clicks: number[];
  sfx: { type: Sfx; time: number }[];
  music: MusicBed | null;
  signal?: AbortSignal;
  /** Called when the music goes in. */
  onMusic?: () => void;
}): Promise<string | null> {
  const D = o.duration;
  // Each one-shot sound at its time: clicks and cued effects (an effect's peak lands on its cue).
  const cues = [
    ...o.clicks.map((time) => ({ name: "click", s: CLICK, time })),
    ...o.sfx.map(({ type, time }) => ({ name: type, s: SFX[type], time: time - (SFX[type].lead ?? 0) })),
  ].filter((c) => c.time >= -0.5 && c.time < D - 0.05);

  // 1. Voice bus: clips placed on the timeline (sped up ≤1.35× or trimmed to fit before the next caption).
  let narr: string | null = null;
  if (o.clips.length) {
    const args: string[] = [];
    const chains: string[] = [];
    o.clips.forEach((c, i) => {
      args.push("-i", c.file);
      const len = wavSeconds(c.file);
      let f = `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono`;
      if (len > c.avail) {
        const tempo = len / c.avail;
        f += tempo <= MAX_TEMPO ? `,atempo=${tempo.toFixed(4)}` : `,atempo=${MAX_TEMPO},atrim=0:${n3(c.avail)},afade=t=out:st=${n3(Math.max(0, c.avail - 0.3))}:d=0.3`;
      }
      chains.push(`${f},adelay=${Math.round(c.start * 1000)}:all=1[n${i}]`);
    });
    // A silent bed of exactly D seconds as amix's first input fixes the length (apad after amix
    // is ignored by ffmpeg 6).
    const ins = o.clips.map((_, i) => `[n${i}]`).join("");
    narr = join(o.dir, "narration.wav");
    await runFfmpeg([...args, "-filter_complex", `${chains.join(";")};${silence(D, "mono")}[sil];[sil]${ins}amix=inputs=${o.clips.length + 1}:duration=first:normalize=0:dropout_transition=0,atrim=0:${n3(D)}[out]`, "-map", "[out]", "-ar", "48000", narr], o.signal);
  }

  const music = o.music?.file;
  if (music) {
    o.onMusic?.();
    if (!existsSync(music)) throw new Error(`music file not found: ${music}`);
  }
  if (!narr && !music && !cues.length) return null;

  // 2. Final mix. Levels: voice -16 LUFS, music bed -18 LUFS alone / -22 under the voice; music ducks
  //    under speech; a limiter guards peaks.
  const args: string[] = [];
  const graph: string[] = [];
  const buses: string[] = [];
  let idx = 0;
  if (narr) {
    const gain = -16 - (lufs(narr) ?? -16);
    args.push("-i", narr);
    graph.push(`[${idx++}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${gain.toFixed(2)}dB${music ? ",asplit=2[narr][sc]" : "[narr]"}`);
    buses.push("[narr]");
  }
  if (music) {
    const gain = (narr ? -22 : -18) - o.music!.lufs;
    args.push("-stream_loop", "-1", "-i", music);
    let f = `[${idx++}:a]atrim=0:${n3(D)},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${gain.toFixed(2)}dB`;
    if (narr) {
      graph.push(`${f}[mraw]`);
      f = "[mraw][sc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350:makeup=1";
    }
    graph.push(`${f},afade=t=in:st=0:d=1.5,afade=t=out:st=${n3(Math.max(0, D - 2.5))}:d=2.5[mus]`);
    buses.push("[mus]");
  }
  for (const name of new Set(cues.map((c) => c.name))) {
    const mine = cues.filter((c) => c.name === name);
    args.push("-i", await synthWav(name, mine[0].s));
    const k = idx++;
    const outs = mine.map((_, i) => `[${name}${i}]`);
    graph.push(`[${k}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${mine[0].s.gain}dB${mine.length > 1 ? `,asplit=${mine.length}${outs.join("")}` : outs[0]}`);
    // A cue before 0 s (a peak early in the video) starts the sound part-way through.
    mine.forEach((c, i) => graph.push(`${outs[i]}${c.time < 0 ? `atrim=start=${n3(-c.time)},asetpts=PTS-STARTPTS` : `adelay=${Math.round(c.time * 1000)}:all=1`}[${name}d${i}]`));
    buses.push(...mine.map((_, i) => `[${name}d${i}]`));
  }
  graph.push(`${silence(D, "stereo")}[sil]`);
  graph.push(`[sil]${buses.join("")}amix=inputs=${buses.length + 1}:duration=first:normalize=0:dropout_transition=0,atrim=0:${n3(D)},alimiter=limit=0.9:level=false[out]`);
  const file = join(o.dir, "audio.m4a");
  await runFfmpeg([...args, "-filter_complex", graph.join(";"), "-map", "[out]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", file], o.signal);
  return file;
}
