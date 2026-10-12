// Self-check for auto zoom: node --experimental-strip-types src/main/render/zoom.check.mjs
import assert from "node:assert/strict";
import { FULL, zoomRect } from "./zoom.ts";

const box = (x, y, w = 80, h = 32) => ({ x, y, w, h });
const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 1280 + 1e-9 && r.y + r.h <= 800 + 1e-9;
const zoomed = (r) => r.w < 1280 - 1e-6;

assert.deepEqual(zoomRect([], 3), FULL, "no clicks: no zoom");

// One click at 5 s after a move from 4 s: in from 4 s, full at 5 s, held to 6.2 s, out by 7 s.
const one = [{ type: "move", time: 4, end: 4.9, box: box(600, 380) }, { type: "click", time: 5, box: box(600, 380) }];
assert.deepEqual(zoomRect(one, 3.9), FULL);
assert.ok(zoomed(zoomRect(one, 4.5)) && zoomRect(one, 4.5).w > 1280 / 1.5);
assert.equal(zoomRect(one, 5).w, 1280 / 1.5);
assert.equal(zoomRect(one, 6.1).w, 1280 / 1.5);
assert.deepEqual(zoomRect(one, 7.1), FULL);

// No move: the zoom-in still starts 0.6 s before the click.
const bare = [{ type: "click", time: 5, box: box(600, 380) }];
assert.deepEqual(zoomRect(bare, 4.4), FULL);
assert.ok(zoomed(zoomRect(bare, 4.7)));

// A click in the corner: clamped, the stage edge never shows.
const corner = [{ type: "click", time: 2, box: box(1250, 780, 20, 16) }];
for (let t = 0; t < 5; t += 0.05) assert.ok(inside(zoomRect(corner, t)), `inside at ${t}`);

// The next click's zoom-in starts before the zoom-out ends: pan, never back to full.
const two = [...one, { type: "move", time: 6.4, end: 7.3, box: box(100, 100) }, { type: "click", time: 7.4, box: box(100, 100) }];
for (let t = 5; t <= 7.4; t += 0.05) assert.ok(zoomed(zoomRect(two, t)), `still zoomed at ${t}`);
assert.equal(zoomRect(two, 7.4).x, 0, "on the second target (clamped to the left edge)");

console.log("zoom: ok");
