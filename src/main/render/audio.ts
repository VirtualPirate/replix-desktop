// OWNER: render engine agent. The film's audio track: narration (Kokoro TTS per scene, or the
// uploaded voiceover), a music bed (bundled or uploaded), click sounds. Mixed with ffmpeg.
//
// TTS: kokoro-js (Kokoro-82M, ONNX q8) runs in this process (render mode). The model (~90 MB) is
// downloaded from Hugging Face on first use into a cache shared by every Replix process
// (cacheDir()/models); synthesized clips are cached by text+voice+speed (cacheDir()/tts).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { spawnSync } from "node:child_process";
import { musicDir } from "../paths";
import { ffmpegPath, probeDuration, runFfmpeg } from "./ffmpeg";

export type FilmAudio = {
  voice?: string | null;
  speed?: number;
  voiceover?: string | null;
  music?: string | null;
  musicVolume?: number;
  narrationVolume?: number;
  duck?: boolean;
  sfx?: "auto" | "manual" | "off";
};
export type AudioScene = { start: number; duration: number; narration: string };
/** A narration clip placed on the timeline. `avail` = seconds it may last (sped up / trimmed past that). */
export type Clip = { file: string; start: number; avail: number; whole?: boolean };

/** Replix voice → Kokoro voice. Two female (US, UK), two male. The package keeps only these voice files
 *  (package.json build.files, kokoro-js/voices): add a voice there too. */
export const VOICES: Record<string, string> = { ava: "af_heart", maya: "bf_emma", leo: "am_michael", sam: "am_fenrir" };
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const LEAD_S = 0.3; // narration starts this long into its scene
const TAIL_S = 0.2;
const MAX_TEMPO = 1.35;

/**
 * Bundled beds (resources/music, see its LICENSES.md). Two licensed tracks; `calm-drive` and `pulse`
 * are derived variants: another start point plus a gentle tempo/EQ change.
 */
const TRACKS: Record<string, { file: string; ss: number; af: string }> = {
  "soft-focus": { file: "paulyudin-background-background-music-574010.mp3", ss: 0, af: "" },
  "calm-drive": { file: "paulyudin-background-background-music-574010.mp3", ss: 38, af: "atempo=0.94,lowpass=f=6500" },
  "bright-start": { file: "kornevmusic-upbeat-happy-corporate-487426.mp3", ss: 0, af: "" },
  pulse: { file: "kornevmusic-upbeat-happy-corporate-487426.mp3", ss: 26, af: "atempo=1.05,bass=g=4:f=110" },
};

/** Cache shared by the app and render-mode processes (their userData differ). */
export function cacheDir(): string {
  if (process.env.REPLIX_CACHE_DIR) return process.env.REPLIX_CACHE_DIR;
  if (process.platform === "darwin") return join(homedir(), "Library", "Caches", "replix");
  if (process.platform === "win32") return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "replix", "cache");
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "replix");
}

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");

/* ---------------- TTS ---------------- */

type Kokoro = { stream(text: unknown, o: { voice: string; speed: number }): AsyncIterable<{ audio: { audio: Float32Array; sampling_rate: number } }> };
type Splitter = { push(...t: string[]): void; close(): void };
let model: Promise<{ tts: Kokoro; Splitter: new () => Splitter }> | null = null;

function kokoro() {
  model ??= (async () => {
    // require (not import) so kokoro-js and this file share one @huggingface/transformers instance.
    const req = createRequire(__filename);
    const tr = req("@huggingface/transformers");
    tr.env.cacheDir = join(cacheDir(), "models");
    const { KokoroTTS, TextSplitterStream } = req("kokoro-js");
    return { tts: await KokoroTTS.from_pretrained(MODEL, { dtype: "q8", device: "cpu" }), Splitter: TextSplitterStream };
  })();
  model.catch(() => (model = null));
  return model;
}

function writeWav(file: string, samples: Float32Array, rate: number) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  writeFileSync(file, b);
}

/** True once the voice model is in the cache (first use downloads ~90 MB). */
export const ttsCached = () => existsSync(join(cacheDir(), "models", MODEL, "onnx", "model_quantized.onnx"));

/** Speaks `text` with a Replix voice; returns a cached wav. */
export async function speak(text: string, voice: string, speed = 1): Promise<string> {
  const id = VOICES[voice] ?? VOICES.ava;
  const dir = join(cacheDir(), "tts");
  const file = join(dir, `${sha1(`${MODEL}|q8|${id}|${speed}|${text}`)}.wav`);
  if (existsSync(file)) return file;
  const { tts, Splitter } = await kokoro();
  // Sentence by sentence (Kokoro truncates long inputs). The splitter must be closed, or the
  // stream waits for more text forever.
  const sentences = new Splitter();
  sentences.push(text);
  sentences.close();
  const parts: Float32Array[] = [];
  let rate = 24000;
  for await (const { audio } of tts.stream(sentences, { voice: id, speed })) {
    parts.push(audio.audio);
    rate = audio.sampling_rate;
  }
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) all.set(p, (o += p.length) - p.length);
  mkdirSync(dir, { recursive: true });
  writeWav(`${file}.tmp`, all, rate);
  renameSync(`${file}.tmp`, file);
  return file;
}

/** TTS for every scene (or the uploaded voiceover). Start it early: it runs while frames render. */
export async function prepareNarration(audio: FilmAudio | undefined, scenes: AudioScene[], duration: number): Promise<Clip[]> {
  if (!audio) return [];
  const voice = audio.voice && VOICES[audio.voice] ? audio.voice : null;
  if (!voice) {
    if (audio.voiceover && audio.voice !== "none") {
      if (!existsSync(audio.voiceover)) throw new Error(`voiceover file not found: ${audio.voiceover}`);
      return [{ file: audio.voiceover, start: 0, avail: duration, whole: true }];
    }
    return [];
  }
  const speed = [0.8, 1, 1.2].includes(Number(audio.speed)) ? Number(audio.speed) : Math.min(1.5, Math.max(0.6, Number(audio.speed) || 1));
  const clips: Clip[] = [];
  for (const s of scenes) {
    const text = s.narration.trim();
    if (!text) continue;
    clips.push({ file: await speak(text, voice, speed), start: s.start + LEAD_S, avail: Math.max(0.5, s.duration - LEAD_S - TAIL_S) });
  }
  return clips;
}

/* ---------------- mix ---------------- */

/** Integrated loudness via ffmpeg's ebur128 summary (stderr). */
function lufs(file: string, inputArgs: string[] = [], af = ""): number | null {
  const r = spawnSync(ffmpegPath(), ["-hide_banner", "-nostats", ...inputArgs, "-i", file, "-af", `${af ? `${af},` : ""}ebur128=framelog=quiet`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 24 });
  const m = /Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+) LUFS/.exec(r.stderr ?? "");
  const v = m ? parseFloat(m[1]) : NaN;
  return Number.isFinite(v) && v > -70 ? v : null;
}

/** A short soft click, generated once. */
async function clickWav(): Promise<string> {
  const file = join(cacheDir(), "sfx", "click-v1.wav");
  if (existsSync(file)) return file;
  mkdirSync(join(cacheDir(), "sfx"), { recursive: true });
  const expr = "0.5*exp(-t*170)*sin(2*PI*1250*t)+0.22*exp(-t*650)*sin(2*PI*3200*t)+0.12*exp(-t*900)*(2*random(0)-1)";
  await runFfmpeg(["-f", "lavfi", "-i", `aevalsrc='${expr}':s=48000:d=0.09`, "-af", "afade=t=in:d=0.002,highpass=f=250,afade=t=out:st=0.06:d=0.03", "-ac", "1", `${file}.tmp.wav`]);
  renameSync(`${file}.tmp.wav`, file);
  return file;
}

function musicSource(music: string): { file: string; ss: number; af: string } {
  if (TRACKS[music]) return { ...TRACKS[music], file: join(musicDir(), TRACKS[music].file) };
  if (isAbsolute(music)) return { file: music, ss: 0, af: "" };
  throw new Error(`unknown music "${music}" (use soft-focus, calm-drive, bright-start, pulse or an absolute file path)`);
}

/** Exactly `d` seconds of silence (the length every mix is cut to). */
const silence = (d: number, layout: "mono" | "stereo") => `anullsrc=r=48000:cl=${layout}:d=${d.toFixed(3)},aformat=sample_fmts=fltp`;
const db = (lin: number) => 20 * Math.log10(Math.max(lin, 1e-6));
const n3 = (v: number) => v.toFixed(3);

/**
 * Mixes narration clips, music and clicks into one track for a `duration`-second video.
 * Returns an .m4a in `dir`, or null when the film is silent.
 */
export async function mixAudio(o: {
  dir: string;
  duration: number;
  clips: Clip[];
  clicks: number[];
  audio: FilmAudio | undefined;
  signal?: AbortSignal;
  onStep?: (step: "music") => void;
}): Promise<string | null> {
  const a = o.audio ?? {};
  const D = o.duration;
  const vol = (v: unknown, d: number) => Math.min(100, Math.max(0, Number.isFinite(Number(v)) ? Number(v) : d));
  const narrGain = vol(a.narrationVolume, 80) / 80;
  const musicGain = vol(a.musicVolume, 30) / 30;
  const clicks = a.sfx === "off" ? [] : o.clicks.filter((t) => t >= 0 && t < D - 0.05);

  // 1. Narration bus: clips placed on the timeline (sped up ≤1.35× or trimmed to fit their scene).
  let narr: string | null = null;
  if (o.clips.length && narrGain > 0) {
    const args: string[] = [];
    const chains: string[] = [];
    o.clips.forEach((c, i) => {
      args.push("-i", c.file);
      const len = probeDuration(c.file);
      let f = `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono`;
      if (c.whole) f += `,atrim=0:${n3(D)}`;
      else if (len > c.avail) {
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

  o.onStep?.("music");
  const src = a.music ? musicSource(a.music) : null;
  if (src && !existsSync(src.file)) throw new Error(`music file not found: ${src.file}`);
  if (!narr && !(src && musicGain > 0) && !clicks.length) return null;

  // 2. Final mix. Levels: narration -16 LUFS, music bed -18 LUFS alone / -22 under narration, both
  //    scaled by their volume (default = 0 dB); music ducks under speech; a limiter guards peaks.
  const args: string[] = [];
  const graph: string[] = [];
  const buses: string[] = [];
  let idx = 0;
  if (narr) {
    const gain = -16 - (lufs(narr) ?? -16) + db(narrGain);
    args.push("-i", narr);
    graph.push(`[${idx++}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${gain.toFixed(2)}dB${a.duck !== false && src && musicGain > 0 ? ",asplit=2[narr][sc]" : "[narr]"}`);
    buses.push("[narr]");
  }
  if (src && musicGain > 0) {
    const input = ["-stream_loop", "-1", ...(src.ss ? ["-ss", String(src.ss)] : [])];
    const measured = lufs(src.file, [...(src.ss ? ["-ss", String(src.ss)] : []), "-t", n3(Math.min(D, 120))], src.af);
    const target = narr ? -22 : -18;
    const gain = target - (measured ?? -14) + db(musicGain);
    args.push(...input, "-i", src.file);
    let f = `[${idx++}:a]${src.af ? `${src.af},` : ""}atrim=0:${n3(D)},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${gain.toFixed(2)}dB`;
    if (narr && a.duck !== false) {
      graph.push(`${f}[mraw]`);
      f = "[mraw][sc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=350:makeup=1";
    }
    graph.push(`${f},afade=t=in:st=0:d=1.5,afade=t=out:st=${n3(Math.max(0, D - 2.5))}:d=2.5[mus]`);
    buses.push("[mus]");
  }
  if (clicks.length) {
    args.push("-i", await clickWav());
    const k = idx++;
    const outs = clicks.map((_, i) => `[c${i}]`);
    graph.push(`[${k}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,volume=-6dB${clicks.length > 1 ? `,asplit=${clicks.length}${outs.join("")}` : "[c0]"}`);
    clicks.forEach((t, i) => graph.push(`[c${i}]adelay=${Math.round(t * 1000)}:all=1[cd${i}]`));
    buses.push(...clicks.map((_, i) => `[cd${i}]`));
  }
  graph.push(`${silence(D, "stereo")}[sil]`);
  graph.push(`[sil]${buses.join("")}amix=inputs=${buses.length + 1}:duration=first:normalize=0:dropout_transition=0,atrim=0:${n3(D)},alimiter=limit=0.9:level=false[out]`);
  const file = join(o.dir, "audio.m4a");
  await runFfmpeg([...args, "-filter_complex", graph.join(";"), "-map", "[out]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", file], o.signal);
  return file;
}
