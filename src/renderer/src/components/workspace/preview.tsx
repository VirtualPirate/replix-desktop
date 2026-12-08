import { CircleNotch, DownloadSimple, Pause, Play, SpeakerHigh, SpeakerLow, SpeakerX } from "@phosphor-icons/react/ssr";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { FRAMES, STYLES, SIZES, frameOf } from "@shared/options";
import type { Demo, VideoFormat, Version } from "@shared/types";
import { api } from "@/lib/api";
import { formatTime, pendingRun, useStore } from "@/lib/store";
import { Button, IconButton } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { StopButton } from "./chat-bar";
import { ExportDialog } from "./export-dialog";
import { FrameSample } from "./frame-sample";
import { OWN_CAMERA } from "./tools-panel";

// The preview pane always shows the latest version: an empty frame before v1
// (with Stop while v1 is being made), then its mp4 with a header (Export…)
// and a dock: transport and volume, a ruler over a filmstrip of the video's
// frames, and a playhead. No version switcher.

/** The largest box of the format's ratio that fits the pane. */
function fit(format: VideoFormat): CSSProperties {
  const [w, h] = SIZES[format];
  return { aspectRatio: `${w} / ${h}`, width: `min(100cqw, calc(100cqh * ${w / h}))` };
}

/** Arrow keys on the playhead jump 5 s, Page keys 15 s; the mouse scrubs smoothly. */
const SEEK_KEYS: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -15, PageUp: 15 };

/** A filmstrip tile: 16:9 at the strip's 48px height. */
const TILE_W = 85;

// Volume and mute are a per-browser preference, kept outside the store like onboarding:
// they survive a new version (Player remounts) and a restart.
const VOLUME_KEY = "playerVolume";
type Sound = { volume: number; muted: boolean };
function loadSound(): Sound {
  try {
    const { volume, muted } = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? "");
    if (typeof volume === "number" && volume >= 0 && volume <= 1) return { volume, muted: muted === true };
  } catch {
    // Nothing stored or storage unavailable: the default.
  }
  return { volume: 1, muted: false };
}
function saveSound(s: Sound) {
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify(s));
  } catch {
    // Storage unavailable: the level resets next time, which is fine.
  }
}

/** Draws the video's current frame into a tile, cover-cropped (a 9:16 video loses its bars). */
function paint(c: HTMLCanvasElement | null | undefined, src: HTMLVideoElement) {
  if (!c || !src.videoWidth) return;
  c.width = Math.round(c.clientWidth * devicePixelRatio);
  c.height = Math.round(c.clientHeight * devicePixelRatio);
  const s = Math.max(c.width / src.videoWidth, c.height / src.videoHeight);
  const w = src.videoWidth * s;
  const h = src.videoHeight * s;
  c.getContext("2d")?.drawImage(src, (c.width - w) / 2, (c.height - h) / 2, w, h);
}

function Player({ v }: { v: Version }) {
  const video = useRef<HTMLVideoElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const tiles = useRef<(HTMLCanvasElement | null)[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(v.duration);
  const [scrubbing, setScrubbing] = useState(false);
  const [sound, setSound] = useState(loadSound);
  const lastVolume = useRef(sound.volume || 1);
  const [stripW, setStripW] = useState(0);
  const [drawn, setDrawn] = useState(0);
  const url = api.files.url(v.video);
  const count = Math.ceil(stripW / TILE_W);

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

  useEffect(() => {
    const el = video.current;
    if (el) {
      el.volume = sound.volume;
      el.muted = sound.muted;
    }
    saveSound(sound);
  }, [sound]);

  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setStripW(e.borderBoxSize[0].inlineSize));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Frames come from a second, detached <video> of the same file, seeked tile by tile, left to right.
  // Only a new tile count starts over (stripW is read, not a dependency); unmount cancels.
  useEffect(() => {
    if (!count) return;
    let live = true;
    const src = document.createElement("video");
    src.muted = true;
    src.preload = "auto";
    src.src = url;
    const next = (ev: string) =>
      new Promise<void>((ok, fail) => {
        src.addEventListener(ev, () => ok(), { once: true });
        src.addEventListener("error", fail, { once: true });
      });
    setDrawn(0);
    void (async () => {
      await next("loadedmetadata");
      for (let i = 0; i < count && live; i++) {
        src.currentTime = (((i + 0.5) * TILE_W) / stripW) * src.duration;
        await next("seeked");
        if (!live) return;
        try {
          paint(tiles.current[i], src);
        } catch {
          // The tile stays plain: the strip is decoration, seeking still works.
        }
        setDrawn(i + 1);
      }
    })().catch(() => live && setDrawn(count));
    return () => {
      live = false;
      src.removeAttribute("src");
      src.load();
    };
  }, [url, count]);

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

  // Click the ruler or strip to jump; drag to scrub. The video pauses while dragging.
  const scrub = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const resume = !!video.current && !video.current.paused;
    video.current?.pause();
    const seekTo = (x: number) => {
      const r = strip.current?.getBoundingClientRect();
      if (r) seek(((x - r.left) / r.width) * total);
    };
    seekTo(e.clientX);
    const move = (ev: PointerEvent) => seekTo(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      setScrubbing(false);
      if (resume) void video.current?.play();
    };
    document.body.style.cursor = "ew-resize";
    setScrubbing(true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const silent = sound.muted || sound.volume === 0;
  const shown = sound.muted ? 0 : sound.volume;
  const SpeakerIcon = silent ? SpeakerX : sound.volume < 0.5 ? SpeakerLow : SpeakerHigh;
  const toggleMute = () => {
    if (silent) setSound({ volume: lastVolume.current, muted: false });
    else {
      lastVolume.current = sound.volume;
      setSound({ ...sound, muted: true });
    }
  };

  // Labels every 5/10/15/30/60 s, the first step that leaves 56px between them; minor ticks at a fifth.
  const pps = total > 0 ? stripW / total : 0;
  const step = [5, 10, 15, 30, 60].find((s) => s * pps >= 56) ?? 60;
  const ticks = total > 0 ? Array.from({ length: Math.floor((total + 1e-6) / (step / 5)) + 1 }, (_, k) => (k * step) / 5) : [];
  const at = (t: number) => `${(t / total) * 100}%`;

  return (
    <>
      <div className="grid min-h-0 flex-1 place-items-center px-2xl py-lg [container-type:size]">
        <video
          ref={video}
          src={url}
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
      <div className="shrink-0 border-t border-border bg-surface">
        <div className="flex h-11 items-center gap-md px-2xl">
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
          <div className="ml-auto flex shrink-0 items-center gap-2xs">
            <IconButton label={silent ? "Unmute" : "Mute"} onClick={toggleMute}>
              <SpeakerIcon aria-hidden="true" weight="fill" className="size-3.5" />
            </IconButton>
            <input
              type="range"
              aria-label="Volume"
              aria-valuetext={`${Math.round(shown * 100)}%`}
              min={0}
              max={1}
              step={0.05}
              value={shown}
              onChange={(e) => {
                const volume = Number(e.target.value);
                if (volume > 0) lastVolume.current = volume;
                setSound({ volume, muted: volume === 0 });
              }}
              className="rx-range w-22"
              style={{ "--fill": `${shown * 100}%` } as CSSProperties}
            />
          </div>
        </div>
        <div className="relative mx-2xl cursor-pointer touch-none select-none pb-md" onPointerDown={scrub}>
          <div aria-hidden="true" className="relative h-5">
            {ticks.map((t, k) => (
              <span key={t} className={cn("absolute bottom-0 w-px", k % 5 ? "h-1 bg-border" : "h-2 bg-border-strong")} style={{ left: at(t) }} />
            ))}
            {ticks
              .filter((t, k) => k % 5 === 0 && (total - t) * pps >= 18)
              .map((t) => (
                <span key={`l${t}`} className={cn("tabular absolute top-0 font-mono text-footnote text-subtle", t > 0 && "-translate-x-1/2")} style={{ left: at(t) }}>
                  {formatTime(t)}
                </span>
              ))}
          </div>
          <div ref={strip} aria-hidden="true" className="mt-2xs flex h-12 overflow-hidden rounded-xs border border-border bg-surface-muted">
            {Array.from({ length: count }, (_, i) => (
              <canvas
                key={i}
                ref={(el) => {
                  tiles.current[i] = el;
                }}
                className={cn("h-full shrink-0 border-r border-[rgb(0_0_0/0.35)]", i >= drawn && "shimmer")}
                style={{ width: TILE_W }}
              />
            ))}
          </div>
          <div className="pointer-events-none absolute top-0 bottom-md z-10 w-0" style={{ left: total ? at(Math.min(time, total)) : 0 }}>
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-text shadow-[0_0_0_1px_var(--rx-playhead-edge)]" />
            <div
              role="slider"
              tabIndex={0}
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={Math.round(total)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={`${formatTime(time)} of ${formatTime(total)}`}
              onKeyDown={(e) => {
                if (!SEEK_KEYS[e.key]) return;
                e.preventDefault();
                seek(time + SEEK_KEYS[e.key]);
              }}
              className="pointer-events-auto absolute top-0 left-0 size-3 -translate-x-1/2 cursor-ew-resize rounded-pill bg-text shadow-[0_0_0_1px_var(--rx-playhead-edge),var(--rx-shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-selected-border"
            />
            {scrubbing ? (
              <span className="absolute bottom-full left-0 mb-2xs -translate-x-1/2 whitespace-nowrap rounded-pill bg-text px-sm py-inset font-mono text-caption text-bg">
                {formatTime(time)}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}

export function Preview({ demo }: { demo: Demo }) {
  const v = demo.versions.at(-1);
  const making = !v && pendingRun(demo);
  const [exportOpen, setExportOpen] = useState(false);
  // Before v1, from the first Frame pick on: a sample still of the pick in the demo's style (not while v1 is being made,
  // and never for a style that has no Frame section).
  const picked = useStore((s) => s.framePicked.includes(demo.id));
  const sample = !v && !making && picked && !OWN_CAMERA[demo.style] ? { style: demo.style, frame: frameOf(demo.options, demo.style) } : null;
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
            <Button variant="cta" size="regular" data-cmd="export" icon={<DownloadSimple aria-hidden="true" weight="bold" className="size-3.5" />} onClick={() => setExportOpen(true)}>
              Export…
            </Button>
            {exportOpen ? <ExportDialog demo={demo} v={v} onClose={() => setExportOpen(false)} /> : null}
          </div>
          {/* A new version is a new video: the player starts fresh. */}
          <Player key={v.number} v={v} />
        </>
      ) : sample ? (
        <div className="grid min-h-0 flex-1 place-items-center px-2xl py-lg [container-type:size]">
          <div className="flex flex-col items-center gap-sm" style={{ width: "min(100cqw, calc((100cqh - 2rem) * 1.6))" }}>
            <FrameSample style={sample.style} frame={sample.frame} />
            <p className="text-center font-mono text-caption text-subtle">
              Sample · {STYLES.find((x) => x.id === sample.style)?.label} · {FRAMES.find((x) => x.id === sample.frame)?.label} · your video will look like this
            </p>
          </div>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center px-2xl py-lg [container-type:size]">
          <div className="grid place-items-center rounded-lg border border-dashed border-border-strong bg-surface" style={fit(demo.options.format)}>
            {making ? (
              <div className="flex flex-col items-center gap-md">
                <p className="flex items-center gap-sm text-subheadline text-subtle">
                  <CircleNotch aria-hidden="true" weight="bold" className="size-3.5 animate-spin" />
                  Making v1…
                </p>
                <p className="text-center text-footnote text-subtle">About 20 minutes. Keep this window open.</p>
                <StopButton demo={demo} run={making} />
              </div>
            ) : (
              <p className="flex items-center gap-sm text-subheadline text-subtle">Your video will play here.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
