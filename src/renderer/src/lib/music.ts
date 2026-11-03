// The user's music in the UI: the file picker that adds tracks (the Audio tab, the Music page and its toolbar), and
// the preview player both pages share (design/audio-preview: one sound at a time).
import { useEffect, useRef, useState, type DragEvent } from "react";
import { api } from "./api";
import { useStore } from "./store";

/** Opens the system file picker and hands `then` the files chosen. The input is never in the DOM (e2e answers
 *  Playwright's filechooser event). */
export function pickFiles(then: (files: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = ".mp3,.wav,.m4a,.ogg,.flac,audio/*";
  input.onchange = () => then([...(input.files ?? [])]);
  input.click();
}

/** Opens the system file picker and adds the files chosen, without picking them (the Music page and its toolbar). */
export const pickMusic = () => pickFiles((f) => void useStore.getState().addMusic(f));

/** A drag that carries files (dropped audio files are added). */
export const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");

export type Sample = "voice" | "music";
/** What a preview plays: a voice's sample clip (`id` = the voice) or a track (`id` = a Music id). */
export type Sound = { kind: Sample; id: string };

/** Seconds of a track the preview plays; the last one fades out. */
export const CLIP = 15;
// ponytail: one level for every bundled track (all are -10 to -12 LUFS, so ≈ the render's -18 LUFS music
// alone); the user's tracks are levelled from the loudness measured when they were added.
const MUSIC_VOLUME = 0.45;

/** One sound at a time. It stops on a second press, its end, another sound, or unmount (Tools tab, demo or page switch). */
export function useSample() {
  const el = useRef<HTMLAudioElement | null>(null);
  const raf = useRef(0);
  const [playing, setPlaying] = useState<Sound | null>(null);
  const [time, setTime] = useState({ t: 0, total: 0 });
  const [failed, setFailed] = useState<Sound | null>(null);

  const halt = () => {
    cancelAnimationFrame(raf.current);
    el.current?.pause();
    el.current = null;
  };
  const stop = () => {
    halt();
    setPlaying(null);
  };
  useEffect(() => halt, []);

  const play = (kind: Sample, id: string) => {
    halt();
    setFailed(null);
    // A track of the user's plays Replix's copy at -18 LUFS (as the render's music alone); a bundled one its sample.
    const mine = kind === "music" ? useStore.getState().tracks.find((t) => t.id === id) : undefined;
    const volume = kind === "voice" ? 1 : mine ? Math.min(1, 10 ** ((-18 - mine.lufs) / 20)) : MUSIC_VOLUME;
    const a = new Audio(mine ? api.files.url(mine.file) : `rx-file://sample/${kind}/${id}`);
    a.volume = volume;
    el.current = a;
    // A stopped or replaced sound is no longer ours (pause() also rejects its pending play()).
    const fail = () => {
      if (el.current !== a) return;
      stop();
      setFailed({ kind, id });
    };
    a.onerror = fail;
    a.onended = () => el.current === a && stop();
    a.play().catch(fail);
    setPlaying({ kind, id });
    const tick = () => {
      if (el.current !== a) return;
      const t = a.currentTime;
      if (kind === "music") {
        if (t >= CLIP) return stop();
        a.volume = volume * Math.min(1, CLIP - t);
      }
      // The clip's length once known (0:05 until then); a track shorter than the clip, its own length.
      setTime({ t, total: kind === "music" ? Math.min(CLIP, a.duration || CLIP) : a.duration || 5 });
      raf.current = requestAnimationFrame(tick);
    };
    tick();
  };

  /** Is this sound playing (any of `kind` without an id)? */
  const on = (kind: Sample, id?: string) => playing?.kind === kind && (id === undefined || playing.id === id);
  /** Did it fail to play (any of `kind` without an id)? Cleared by the next press. */
  const didFail = (kind: Sample, id?: string) => failed?.kind === kind && (id === undefined || failed.id === id);
  /** Its button: plays it, or stops it while it plays. */
  const toggle = (kind: Sample, id: string) => (on(kind, id) ? stop() : play(kind, id));

  /** A new pick clears the error; while its kind plays it restarts with it (Off stops). */
  const picked = (kind: Sample, id: string) => {
    setFailed(null);
    if (on(kind)) id === "off" ? stop() : play(kind, id);
  };

  return { playing, time, on, didFail, toggle, play, stop, picked };
}
