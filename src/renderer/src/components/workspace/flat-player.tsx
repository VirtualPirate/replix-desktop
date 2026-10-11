import { Play } from "@phosphor-icons/react/ssr";
import type { Scene } from "@shared/types";
import type { VideoFormat, VideoSettings } from "@shared/types";
import { usePlayback } from "@/lib/playback";
import { Preview } from "./preview";

// A plain video player for finished versions (ready state, share page):
// the preview engine in a flat frame, a thin progress bar, click to
// play or pause, and a round play icon while paused.

const ASPECT: Record<VideoFormat, string> = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" };

export function FlatPlayer({ scenes, settings, format }: { scenes: Scene[]; settings: VideoSettings; format: VideoFormat }) {
  const playing = usePlayback((s) => s.playing);
  const time = usePlayback((s) => s.time);
  const total = usePlayback((s) => s.total);
  return (
    <div data-flat-player className={`relative w-full overflow-hidden rounded-sm ${ASPECT[format]}`}>
      <div className="absolute inset-0">
        <Preview scenes={scenes} settings={settings} format={format} flat />
      </div>
      <button
        type="button"
        aria-label={playing ? "Pause video" : "Play video"}
        onClick={() => usePlayback.getState().toggle()}
        className="absolute inset-0 z-30 grid place-items-center rounded-sm"
      >
        {playing ? null : (
          <span data-paused-icon className="grid size-12 place-items-center rounded-pill bg-surface/80 text-text">
            <Play aria-hidden="true" weight="fill" className="size-5" />
          </span>
        )}
      </button>
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 z-30 h-0.75 bg-(--rx-player-track)">
        <div className="h-full bg-text" style={{ width: `${total ? Math.min(100, (time / total) * 100) : 0}%` }} />
      </div>
    </div>
  );
}
