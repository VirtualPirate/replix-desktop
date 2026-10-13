import { CircleNotch, DownloadSimple, Pause, Play } from "@phosphor-icons/react/ssr";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SIZES } from "@shared/options";
import type { Demo, VideoFormat, Version } from "@shared/types";
import { api } from "@/lib/api";
import { download } from "@/lib/orchestrator";
import { formatTime, pendingRun } from "@/lib/store";
import { Button } from "@/components/ui/button";

// The preview pane always shows the latest version: an empty frame before v1,
// then its mp4 with a header (Download) and a play bar. No version switcher.

/** The largest box of the format's ratio that fits the pane. */
function fit(format: VideoFormat): CSSProperties {
  const [w, h] = SIZES[format];
  return { aspectRatio: `${w} / ${h}`, width: `min(100cqw, calc(100cqh * ${w / h}))` };
}

/** Arrow keys on the scrub bar jump 5 s, Page keys 15 s; the mouse scrubs smoothly. */
const SEEK_KEYS: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -15, PageUp: 15 };

function Player({ v }: { v: Version }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(v.duration);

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
    const el = video.current;
    if (el?.paused) void el.play();
    else el?.pause();
  };
  const seek = (t: number) => {
    const to = Math.min(total, Math.max(0, t));
    if (video.current) video.current.currentTime = to;
    setTime(to);
  };

  return (
    <>
      <div className="grid min-h-0 flex-1 place-items-center px-2xl py-lg [container-type:size]">
        <video
          ref={video}
          src={api.files.url(v.video)}
          playsInline
          preload="auto"
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onLoadedMetadata={(e) => setTotal(e.currentTarget.duration || v.duration)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          className="rounded-lg border border-border bg-letterbox shadow-lg"
          style={fit(v.options.format)}
        />
      </div>
      <div className="flex h-11 shrink-0 items-center gap-md border-t border-border bg-surface px-2xl">
        <button
          type="button"
          data-cmd="play"
          aria-label={playing ? "Pause" : "Play"}
          onClick={toggle}
          className="grid size-(--rx-control-md) shrink-0 place-items-center rounded-pill border border-border-strong text-text transition-colors duration-(--rx-dur) hover:bg-surface-muted"
        >
          {playing ? <Pause aria-hidden="true" weight="fill" className="size-3" /> : <Play aria-hidden="true" weight="fill" className="size-3" />}
        </button>
        <span className="tabular shrink-0 font-mono text-footnote text-text">
          {formatTime(time)} / {formatTime(total)}
        </span>
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${formatTime(time)} of ${formatTime(total)}`}
          min={0}
          max={total || 1}
          step="any"
          value={Math.min(time, total)}
          onChange={(e) => seek(Number(e.target.value))}
          onKeyDown={(e) => {
            if (!SEEK_KEYS[e.key]) return;
            e.preventDefault();
            seek(time + SEEK_KEYS[e.key]);
          }}
          className="rx-range min-w-0 flex-1"
          style={{ "--fill": `${total ? Math.min(100, (time / total) * 100) : 0}%` } as CSSProperties}
        />
      </div>
    </>
  );
}

export function Preview({ demo }: { demo: Demo }) {
  const v = demo.versions.at(-1);
  const making = !v && pendingRun(demo);
  return (
    <div className="flex size-full min-h-0 flex-col">
      {v ? (
        <>
          <div className="flex flex-wrap items-center gap-md px-2xl pt-lg">
            <div className="min-w-0">
              <p className="font-mono text-caption uppercase tracking-wider text-subtle">Latest version</p>
              <h2 className="mt-2xs truncate text-body font-semibold tracking-tight text-text">
                {demo.name} · <span className="font-mono">v{v.number}</span>
              </h2>
            </div>
            <span className="tabular ml-auto rounded-pill border border-border bg-surface px-md py-2xs font-mono text-caption text-muted">
              {formatTime(v.duration)} · {v.options.format}
            </span>
            <Button variant="cta" size="regular" data-cmd="download" icon={<DownloadSimple aria-hidden="true" weight="bold" className="size-3.5" />} onClick={() => void download(demo.id)}>
              Download
            </Button>
          </div>
          {/* A new version is a new video: the player starts fresh. */}
          <Player key={v.number} v={v} />
        </>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center px-2xl py-lg [container-type:size]">
          <div className="grid place-items-center rounded-lg border border-dashed border-border-strong bg-surface" style={fit(demo.options.format)}>
            <p className="flex items-center gap-sm text-subheadline text-subtle">
              {making ? (
                <>
                  <CircleNotch aria-hidden="true" weight="bold" className="size-3.5 animate-spin" />
                  Making v1…
                </>
              ) : (
                "Your video will play here."
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
