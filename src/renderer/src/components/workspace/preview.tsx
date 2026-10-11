import { useReducedMotion as useMotionReduced } from "motion/react";
import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import type { Scene } from "@shared/types";
import { sceneAt } from "@/lib/storyboard";
import type { VideoFormat, VideoSettings } from "@shared/types";
import { usePlayback } from "@/lib/playback";
import { STAGE_H, STAGE_W, TasklyScreen } from "@/components/taskly/screens";
import { CaptionOverlay } from "@/components/video/caption-overlay";
import { cn } from "@/components/ui/cn";

// The live preview: only the video and its captions. Plays the storyboard
// with every effect rendered from scene data: zoom, cursor + click,
// highlight, callout and transitions. Playback controls live in the timeline.

const RATIO: Record<VideoFormat, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
const ZOOM = { off: 1, gentle: 1.15, strong: 1.4 };
const TRANSITION_S = 0.4;
const CLICK_AT = 0.4; // share of the (speed-adjusted) action when the cursor clicks
const HL_FADE_S = 0.2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** A rectangle in stage units (the 1280×720 design size). */
type Box = { x: number; y: number; w: number; h: number };

/**
 * Bounds of an element inside a stage, in stage units. Works at any zoom
 * or transition because every transform on the way is a uniform scale.
 */
function boxOf(stage: HTMLElement, el: Element): Box {
  const s = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const k = s.width / STAGE_W || 1;
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
}

/** The data-target under a point, or else the nearest one. */
function targetAt(stage: HTMLElement, clientX: number, clientY: number): Element | null {
  const hit = document
    .elementsFromPoint(clientX, clientY)
    .map((el) => el.closest("[data-target]"))
    .find((el) => el && stage.contains(el));
  if (hit) return hit;
  let best: Element | null = null;
  let bestD = Infinity;
  stage.querySelectorAll("[data-target]").forEach((el) => {
    const r = el.getBoundingClientRect();
    const dx = Math.max(r.left - clientX, 0, clientX - r.right);
    const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = el;
    }
  });
  return best;
}

function zoomAt(scene: Scene, p: number, reduce: boolean) {
  const z = ZOOM[scene.fx.zoom];
  if (reduce || z === 1) return 1;
  if (p < 0.4) return 1 + (z - 1) * easeInOut(p / 0.4);
  if (p > 0.85) return 1 + (z - 1) * (1 - easeInOut((p - 0.85) / 0.15));
  return z;
}

/** How the 1280×720 stage is fitted (cover) into the frame, cropped around the focus. */
function fit(w: number, h: number, focus: { x: number; y: number }) {
  const s = Math.max(w / STAGE_W, h / STAGE_H);
  const sw = STAGE_W * s;
  const sh = STAGE_H * s;
  const tx = Math.min(0, Math.max(w - sw, w / 2 - focus.x * sw));
  const ty = Math.min(0, Math.max(h - sh, h / 2 - focus.y * sh));
  return { s, tx, ty };
}

/** A box drawn over an element, sized in screen pixels whatever the scale. */
function Outline({ box, inv, style, className }: { box: Box; inv: number; style?: CSSProperties; className?: string }) {
  const pad = `calc(var(--rx-hl-pad) * ${inv})`;
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute", className)}
      style={{
        left: `calc(${box.x}px - ${pad})`,
        top: `calc(${box.y}px - ${pad})`,
        width: `calc(${box.w}px + 2 * ${pad})`,
        height: `calc(${box.h}px + 2 * ${pad})`,
        borderRadius: `calc(var(--rx-hl-radius) * ${inv})`,
        outlineWidth: `calc(var(--rx-hl-ring) * ${inv})`,
        outlineColor: "var(--rx-hl-color)",
        ...style,
      }}
    />
  );
}

function SceneLayer({
  scene,
  p,
  local,
  w,
  h,
  reduce,
  current,
  showTarget,
  hover,
  style,
}: {
  scene: Scene;
  /** Progress of the on-screen action, 0–1 (speed applied). */
  p: number;
  /** Seconds into the scene. */
  local: number;
  w: number;
  h: number;
  reduce: boolean;
  current: boolean;
  /** Outline the scene's target (while choosing a focus). */
  showTarget: boolean;
  hover: Box | null;
  style?: CSSProperties;
}) {
  const { fx } = scene;
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);

  // Measure the target inside the stage. Stage units don't change with zoom,
  // so this only reruns when the screen or target does.
  useLayoutEffect(() => {
    const el = stage.current;
    const t = el?.querySelector(`[data-target="${fx.target}"]`);
    setBox(el && t ? boxOf(el, t) : null);
  }, [scene.screen, scene.updated, fx.target, w, h]);

  const focus = box ? { x: (box.x + box.w / 2) / STAGE_W, y: (box.y + box.h / 2) / STAGE_H } : { x: 0.5, y: 0.5 };
  const { s, tx, ty } = fit(w, h, focus);
  const z = zoomAt(scene, p, reduce);
  const fxPx = focus.x * STAGE_W;
  const fyPx = focus.y * STAGE_H;

  // Cursor travels to the target, then clicks.
  const start = { x: Math.min(0.92, focus.x + 0.22), y: Math.min(0.94, focus.y + 0.3) };
  const travel = reduce ? 1 : easeInOut(clamp01(p / 0.35));
  const cx = (start.x + (focus.x - start.x) * travel) * STAGE_W;
  const cy = (start.y + (focus.y - start.y) * travel) * STAGE_H;
  const clicked = p >= CLICK_AT;
  const ripple = clamp01((p - CLICK_AT) / 0.12);
  const ring = clicked ? 0.5 + 0.5 * Math.sin((p - CLICK_AT) * 40) : 0;
  const clickT = (CLICK_AT * scene.duration) / (fx.speed ?? 1);
  const highlight = fx.highlight && box ? clamp01((local - clickT) / HL_FADE_S) * clamp01((scene.duration - local) / HL_FADE_S) : 0;
  const callout = fx.callout && fx.calloutText ? clamp01((p - 0.45) / 0.08) : 0;
  const inv = 1 / (s * z); // keeps overlay sizes constant on screen at any scale

  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-bg" style={style}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        <div
          ref={stage}
          data-stage={current ? "current" : undefined}
          style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${z})`, transformOrigin: `${fxPx}px ${fyPx}px` }}
          className="theme-light relative"
        >
          <TasklyScreen kind={scene.screen} updated={scene.updated} />

          {/* Highlight: transparent box on the target; its shadow dims the rest. */}
          {highlight > 0 && box ? <Outline box={box} inv={inv} className="outline" style={{ opacity: highlight, boxShadow: "0 0 0 9999px var(--rx-hl-dim)" }} /> : null}

          {showTarget && box ? <Outline box={box} inv={inv} className="outline outline-dashed" /> : null}
          {hover ? <Outline box={hover} inv={inv} className="outline" style={{ opacity: 0.7 }} /> : null}

          {fx.cursor ? (
            <div className="pointer-events-none absolute" style={{ left: cx, top: cy }}>
              {fx.click === "ripple" && clicked && ripple < 1 ? (
                <span
                  className="absolute rounded-pill border-4 border-text"
                  style={{ width: 80, height: 80, left: -40, top: -40, transform: `scale(${0.2 + ripple})`, opacity: 1 - ripple }}
                />
              ) : null}
              {fx.click === "ring" && clicked ? (
                <span className="absolute rounded-pill ring-4 ring-text" style={{ width: 44, height: 44, left: -22, top: -22, opacity: 0.35 + 0.65 * ring }} />
              ) : null}
              <svg width={22 * inv} height={22 * inv} viewBox="0 0 24 24" className="relative -translate-x-[2px] -translate-y-[2px] drop-shadow-md" aria-hidden="true">
                <path d="M4 2.5 19.5 12l-7 1.6L9 20.5z" className="fill-text stroke-surface" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </div>
          ) : null}

          {callout > 0 && fx.calloutPos === "auto" ? (
            <div
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-pill bg-text px-lg py-sm font-semibold text-surface shadow-lg"
              style={{ left: fxPx, top: (box ? box.y : fyPx) - 16 - (1 - callout) * -12, opacity: callout, fontSize: 22 }}
            >
              {fx.calloutText}
            </div>
          ) : null}
        </div>
      </div>

      {callout > 0 && fx.calloutPos !== "auto" ? (
        <div
          className={cn(
            "pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-pill bg-text px-lg py-xs text-subheadline font-semibold text-surface shadow-lg",
            fx.calloutPos === "top" ? "top-[8%]" : "bottom-[16%]",
          )}
          style={{ opacity: callout, transform: `translate(-50%, ${(1 - callout) * 8}px)` }}
        >
          {fx.calloutText}
        </div>
      ) : null}
    </div>
  );
}

export function Preview({
  scenes,
  settings,
  format,
  final = false,
  targetFor = null,
  picking = false,
  onPick,
  flat = false,
}: {
  scenes: Scene[];
  settings: VideoSettings;
  format: VideoFormat;
  final?: boolean;
  /** Scene id whose chosen target is outlined. */
  targetFor?: string | null;
  picking?: boolean;
  /** Called with the data-target the user clicked while picking. */
  onPick?: (target: string) => void;
  /** Ready state and share page: a plain frame, no shadow. */
  flat?: boolean;
}) {
  const time = usePlayback((s) => s.time);
  const reduce = useMotionReduced() ?? false;
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<Box | null>(null);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!scenes.length) return null;
  const { index, local } = sceneAt(scenes, time);
  const scene = scenes[index];
  // Speed plays the recorded action faster; the scene length stays the same.
  const p = clamp01((local * (scene.fx.speed ?? 1)) / scene.duration);
  const prev = index > 0 ? scenes[index - 1] : null;
  const q = clamp01(local / TRANSITION_S);
  // While picking, show only the current scene so clicks land on it.
  const transition = prev && !reduce && !picking && q < 1 ? prev.fx.transition : "cut";
  const { w, h } = size;
  const last = index === scenes.length - 1;

  let incoming: CSSProperties | undefined;
  let outgoing: CSSProperties | undefined;
  if (transition === "fade") outgoing = { opacity: 1 - q };
  if (transition === "slide") {
    incoming = { transform: `translateX(${(1 - easeInOut(q)) * 100}%)` };
    outgoing = { transform: `translateX(${-easeInOut(q) * 100}%)` };
  }
  if (transition === "zoom") incoming = { opacity: q, transform: `scale(${1.1 - 0.1 * q})` };

  const stageEl = () => frame.current?.querySelector<HTMLElement>('[data-stage="current"]') ?? null;
  const pickAt = (e: MouseEvent<HTMLDivElement>) => {
    const st = stageEl();
    if (!picking || !onPick || !st) return;
    const t = targetAt(st, e.clientX, e.clientY)?.getAttribute("data-target");
    if (t) onPick(t);
    setHover(null);
  };
  const hoverAt = (e: MouseEvent<HTMLDivElement>) => {
    const st = stageEl();
    if (!picking || !st) return;
    const t = targetAt(st, e.clientX, e.clientY);
    setHover(t ? boxOf(st, t) : null);
  };

  const layer = (sc: Scene, lp: number, ll: number, cur: boolean, st?: CSSProperties) => (
    <SceneLayer
      scene={sc}
      p={lp}
      local={ll}
      w={w}
      h={h}
      reduce={reduce}
      current={cur}
      showTarget={cur && (picking || targetFor === sc.id)}
      hover={cur && picking ? hover : null}
      style={st}
    />
  );

  return (
    <div className="flex size-full items-center justify-center [container-type:size]">
      <div
        ref={frame}
        onClick={pickAt}
        onMouseMove={hoverAt}
        onMouseLeave={() => setHover(null)}
        className={cn(
          "relative overflow-hidden bg-bg",
          flat ? "rounded-sm border border-(--rx-player-border)" : "rounded-lg border border-border shadow-lg",
          picking && "cursor-crosshair ring-2 ring-selected-border",
        )}
        style={{ aspectRatio: `${RATIO[format]}`, width: `min(100cqw, calc(100cqh * ${RATIO[format]}))` }}
        aria-label={`Preview, scene ${index + 1} of ${scenes.length}: ${scene.title}`}
        role="img"
      >
        {w > 0 ? (
          <>
            {transition !== "cut" && prev ? (
              transition === "fade" ? (
                <>
                  {layer(scene, p, local, true)}
                  {layer(prev, 1, prev.duration, false, outgoing)}
                </>
              ) : (
                <>
                  {layer(prev, 1, prev.duration, false, outgoing)}
                  {layer(scene, p, local, true, incoming)}
                </>
              )
            ) : (
              layer(scene, p, local, true)
            )}

            {/* Brand */}
            {settings.brand !== "none" ? (
              <div className="pointer-events-none absolute right-md top-md z-20">
                {settings.brand === "upload" && settings.logoUrl ? (
                  <img src={settings.logoUrl} alt="" className="h-7 w-auto max-w-24 rounded-xs object-contain" />
                ) : (
                  <span className="flex items-center gap-xs rounded-pill bg-surface px-sm py-2xs text-footnote font-semibold text-text shadow-sm">
                    <span className="grid size-4 place-items-center rounded-xs bg-text text-surface">T</span>Taskly
                  </span>
                )}
              </div>
            ) : null}
            {last && p > 0.55 && settings.brand !== "none" ? (
              <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-overlay" style={{ opacity: clamp01((p - 0.55) / 0.1) }}>
                {settings.brand === "upload" && settings.logoUrl ? (
                  <img src={settings.logoUrl} alt="" className="max-h-[30%] max-w-[40%] rounded-md bg-surface object-contain p-md shadow-lg" />
                ) : (
                  <span className="flex items-center gap-sm rounded-pill bg-surface px-xl py-md text-title2 font-semibold text-text shadow-lg">
                    <span className="grid size-8 place-items-center rounded-sm bg-text text-surface">T</span>Taskly
                  </span>
                )}
              </div>
            ) : null}

            {final ? (
              <span className="absolute left-md top-md z-20 rounded-pill bg-active px-md py-2xs text-footnote font-semibold text-on-active shadow-sm">Final</span>
            ) : null}

            <CaptionOverlay text={scene.narration} settings={settings} scale={h / 540} />
          </>
        ) : null}
      </div>
    </div>
  );
}
