// Auto zoom: which part of the 1280×800 stage the frame shows at time t, from the pointer timeline.
import type { Box, Timeline } from "@shared/types";

export type Rect = { x: number; y: number; w: number; h: number };

const SW = 1280;
const SH = 800;
export const FULL: Rect = { x: 0, y: 0, w: SW, h: SH };
const ZOOM = 1.5;
const LEAD = 0.6; // the zoom-in starts at least this long before the click
const HOLD = 1.2; // after the click
const OUT = 0.8;

const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);

/** The stage zoomed up to ZOOM× on a box (less when the box is big), kept inside the stage. */
function on(b: Box): Rect {
  const z = Math.max(1, Math.min(ZOOM, (SW * 0.8) / b.w, (SH * 0.8) / b.h));
  const w = SW / z;
  const h = SH / z;
  return { x: clamp(b.x + b.w / 2 - w / 2, SW - w), y: clamp(b.y + b.h / 2 - h / 2, SH - h), w, h };
}

/**
 * For each click: ease in from the start of the move that leads to it (at least LEAD s before the
 * click), hold HOLD s after it, ease out over OUT s; when the next click's zoom-in starts before
 * that zoom-out ends, pan to it instead. Every rect is inside the stage, so its edge never shows.
 */
export function zoomRect(pointer: Timeline["pointer"], t: number): Rect {
  const keys: [number, Rect][] = [[0, FULL]]; // between two keys the rect eases from one to the other
  let moveAt = Infinity;
  let prev: { time: number; rect: Rect } | null = null;
  for (const p of [...pointer].sort((a, b) => a.time - b.time)) {
    if (p.type === "move") {
      moveAt = p.time;
      continue;
    }
    const from = Math.max(0, Math.min(moveAt, p.time - LEAD));
    const rect = on(p.box);
    if (prev && from < prev.time + HOLD + OUT) keys.push([Math.max(from, prev.time), prev.rect]);
    else {
      if (prev) keys.push([prev.time + HOLD, prev.rect], [prev.time + HOLD + OUT, FULL]);
      keys.push([from, FULL]);
    }
    keys.push([p.time, rect]);
    prev = { time: p.time, rect };
    moveAt = Infinity;
  }
  if (prev) keys.push([prev.time + HOLD, prev.rect], [prev.time + HOLD + OUT, FULL]);
  const i = keys.findIndex(([k]) => k > t);
  if (i < 0) return keys[keys.length - 1][1];
  const [t0, a] = keys[i - 1];
  const [t1, b] = keys[i];
  const k = ease((t - t0) / (t1 - t0));
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k };
}
