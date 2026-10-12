import { useEffect, useRef } from "react";
import type { VideoFormat } from "@shared/types";
import { api } from "@/lib/api";
import { usePlayback } from "@/lib/playback";
import { cn } from "@/components/ui/cn";

const RATIO: Record<VideoFormat, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
/** How far the video may drift from the clock before it's seeked. */
const DRIFT_S = 0.3;

/**
 * A rendered version's mp4, driven by the shared playback clock: the
 * timeline's play/pause/seek control it, and while it plays its own time
 * drives the clock (so the playhead follows the real video).
 */
export function VersionVideo({ src, format, final = false, flat = false }: { src: string; format: VideoFormat; final?: boolean; flat?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let raf = 0;
    // The mp4 can be a little shorter or longer than the storyboard: map its time onto the clock in proportion.
    const k = () => (v.duration > 0 && usePlayback.getState().total > 0 ? v.duration / usePlayback.getState().total : 1);
    const follow = () => {
      // Video time → clock while playing.
      if (!v.paused && !v.seeking) usePlayback.setState({ time: Math.min(v.currentTime / k(), Math.max(0, usePlayback.getState().total - 0.01)) });
      raf = requestAnimationFrame(follow);
    };
    const sync = ({ time, playing }: { time: number; playing: boolean }) => {
      if (Math.abs(v.currentTime - time * k()) > DRIFT_S) v.currentTime = time * k();
      if (playing && v.paused) void v.play().catch(() => {});
      if (!playing && !v.paused) v.pause();
    };
    sync(usePlayback.getState());
    const unsub = usePlayback.subscribe(sync);
    raf = requestAnimationFrame(follow);
    // At the end, start over like the clock does.
    const ended = () => usePlayback.getState().seek(0);
    v.addEventListener("ended", ended);
    return () => {
      unsub();
      cancelAnimationFrame(raf);
      v.removeEventListener("ended", ended);
    };
  }, [src]);

  return (
    <div className="flex size-full items-center justify-center [container-type:size]">
      <div
        className={cn("relative overflow-hidden bg-bg", flat ? "rounded-sm border border-(--rx-player-border)" : "rounded-lg border border-border shadow-lg")}
        style={{ aspectRatio: `${RATIO[format]}`, width: `min(100cqw, calc(100cqh * ${RATIO[format]}))` }}
      >
        <video ref={ref} src={api.files.url(src)} playsInline preload="auto" className="absolute inset-0 size-full object-contain" />
        {final ? <span className="absolute left-md top-md z-20 rounded-pill bg-active px-md py-2xs text-footnote font-semibold text-on-active shadow-sm">Final</span> : null}
      </div>
    </div>
  );
}
