// The video's audio track: the voice (Kokoro TTS, one clip per caption), a bundled music bed, click
// sounds. Mixed with ffmpeg.
//
// TTS: kokoro-js (Kokoro-82M, ONNX q8) runs in this process (render mode). The model (~90 MB) is
// downloaded from Hugging Face on first use into a cache shared by every Replix process
// (cacheDir()/models); synthesized clips are cached by text+voice (cacheDir()/tts).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import type { Music, Timeline, Voice } from "@shared/types";
import { musicDir } from "../paths";
import { ffmpegPath, probeDuration, runFfmpeg } from "./ffmpeg";

/** A voice clip placed on the timeline. `avail` = seconds it may last (sped up / trimmed past that). */
export type Clip = { file: string; start: number; avail: number };

/** Replix voice → Kokoro voice. Two female (US, UK), two male. The package keeps only these voice files
 *  (package.json build.files, kokoro-js/voices): add a voice there too. */
const VOICES: Record<Exclude<Voice, "off">, string> = { ava: "af_heart", maya: "bf_emma", leo: "am_michael", sam: "am_fenrir" };
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const MAX_TEMPO = 1.35;

/**
 * Bundled beds (resources/music, see its LICENSES.md). Two licensed tracks; `calm-drive` and `pulse`
 * are pre-rendered variants of those files (seek + tempo/EQ already baked into the mp3).
 */
const TRACKS: Record<Exclude<Music, "off">, string> = {
  "soft-focus": "paulyudin-background-background-music-574010.mp3",
  "calm-drive": "calm-drive.mp3",
  "bright-start": "kornevmusic-upbeat-happy-corporate-487426.mp3",
  pulse: "pulse.mp3",
};

/** Cache shared by the app and render-mode processes (their userData differ). */
function cacheDir(): string {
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

/** Speaks `text` with a Replix voice at 1×; returns a cached wav. */
async function speak(text: string, voice: Exclude<Voice, "off">): Promise<string> {
  const id = VOICES[voice];
  const dir = join(cacheDir(), "tts");
  const file = join(dir, `${sha1(`${MODEL}|q8|${id}|1|${text}`)}.wav`);
  if (existsSync(file)) return file;
  const { tts, Splitter } = await kokoro();
  // Sentence by sentence (Kokoro truncates long inputs). The splitter must be closed, or the
  // stream waits for more text forever.
  const sentences = new Splitter();
  sentences.push(text);
  sentences.close();
  const parts: Float32Array[] = [];
  let rate = 24000;
  for await (const { audio } of tts.stream(sentences, { voice: id, speed: 1 })) {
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

/* ---------------- mix ---------------- */

/** Integrated loudness via ffmpeg's ebur128 summary (stderr). */
function lufs(file: string, inputArgs: string[] = []): number | null {
  const r = spawnSync(ffmpegPath(), ["-hide_banner", "-nostats", ...inputArgs, "-i", file, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 24 });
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

/** Exactly `d` seconds of silence (the length every mix is cut to). */
const silence = (d: number, layout: "mono" | "stereo") => `anullsrc=r=48000:cl=${layout}:d=${d.toFixed(3)},aformat=sample_fmts=fltp`;
const n3 = (v: number) => v.toFixed(3);

/**
 * Mixes voice clips, music and clicks into one track for a `duration`-second video.
 * Returns an .m4a in `dir`, or null when the video is silent.
 */
export async function mixAudio(o: {
  dir: string;
  duration: number;
  clips: Clip[];
  clicks: number[];
  music: Music;
  signal?: AbortSignal;
  /** Called when the music goes in. */
  onMusic?: () => void;
}): Promise<string | null> {
  const D = o.duration;
  const clicks = o.clicks.filter((t) => t >= 0 && t < D - 0.05);

  // 1. Voice bus: clips placed on the timeline (sped up ≤1.35× or trimmed to fit before the next caption).
  let narr: string | null = null;
  if (o.clips.length) {
    const args: string[] = [];
    const chains: string[] = [];
    o.clips.forEach((c, i) => {
      args.push("-i", c.file);
      const len = probeDuration(c.file);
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

  const music = o.music === "off" ? null : join(musicDir(), TRACKS[o.music]);
  if (music) {
    o.onMusic?.();
    if (!existsSync(music)) throw new Error(`music file not found: ${music}`);
  }
  if (!narr && !music && !clicks.length) return null;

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
    const gain = (narr ? -22 : -18) - (lufs(music, ["-t", n3(Math.min(D, 120))]) ?? -14);
    args.push("-stream_loop", "-1", "-i", music);
    let f = `[${idx++}:a]atrim=0:${n3(D)},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${gain.toFixed(2)}dB`;
    if (narr) {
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
