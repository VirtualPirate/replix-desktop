import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Play, SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react/ssr";
import type { VideoFormat } from "@shared/types";
import { api } from "@/lib/api";
import { formatTime } from "@/lib/storyboard";

// A plain video player for finished versions (the ready state): the rendered
// mp4 in a flat frame, a thin progress bar you can click or drag to seek,
// click to play or pause, and a round play icon while paused. It starts
// muted and looping; playing it yourself turns the sound on.

const ASPECT: Record<VideoFormat, string> = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" };
const STEP_S = 5;

export function FlatPlayer({ src, poster, format }: { src?: string; poster?: string; format: VideoFormat }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(0);

  // Smooth progress while playing (timeupdate only fires a few times a second).
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      setTime(video.current?.currentTime ?? 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      setMuted(false);
      void v.play();
    } else v.pause();
  };
  const seek = (t: number) => {
    const v = video.current;
    if (!v || !total) return;
    v.currentTime = Math.max(0, Math.min(t, total - 0.05));
    setTime(v.currentTime);
  };
  const seekTo = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * total);
  };

  return (
    <div data-flat-player className={`relative w-full overflow-hidden rounded-sm bg-surface-sunken ${ASPECT[format]}`}>
      {src ? (
        <video
          ref={video}
          src={api.files.url(src)}
          poster={poster ? api.files.url(poster) : undefined}
          autoPlay
          loop
          playsInline
          muted={muted}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onLoadedMetadata={(e) => setTotal(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          className="absolute inset-0 size-full object-contain"
        />
      ) : (
        <div className="shimmer absolute inset-0" />
      )}
      <button
        type="button"
        data-cmd="play"
        aria-label={playing ? "Pause video" : "Play video"}
        disabled={!src}
        onClick={toggle}
        className="absolute inset-0 z-30 grid place-items-center rounded-sm"
      >
        {playing || !src ? null : (
          <span data-paused-icon className="grid size-12 place-items-center rounded-pill bg-surface/80 text-text">
            <Play aria-hidden="true" weight="fill" className="size-5" />
          </span>
        )}
      </button>
      {src ? (
        <button
          type="button"
          aria-label={muted ? "Turn sound on" : "Turn sound off"}
          aria-pressed={!muted}
          onClick={() => setMuted((m) => !m)}
          className="absolute bottom-md right-md z-40 grid size-7 place-items-center rounded-pill bg-surface/80 text-text transition-opacity duration-(--rx-dur) hover:opacity-100 opacity-80"
        >
          {muted ? <SpeakerSlash aria-hidden="true" weight="bold" className="size-3.5" /> : <SpeakerHigh aria-hidden="true" weight="bold" className="size-3.5" />}
        </button>
      ) : null}
      <div
        role="slider"
        tabIndex={src ? 0 : -1}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${formatTime(time)} of ${formatTime(total)}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          seekTo(e);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && seekTo(e)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          seek(time + (e.key === "ArrowRight" ? STEP_S : -STEP_S));
        }}
        className="group absolute inset-x-0 bottom-0 z-40 flex h-3 cursor-pointer items-end"
      >
        <div className="h-0.75 w-full bg-(--rx-player-track) transition-[height] duration-(--rx-dur) group-hover:h-1.5">
          <div className="h-full bg-text" style={{ width: `${total ? Math.min(100, (time / total) * 100) : 0}%` }} />
        </div>
      </div>
    </div>
  );
}
