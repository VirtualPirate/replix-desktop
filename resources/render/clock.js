// Virtual time for deterministic capture. The render engine inserts this as the first script of the
// demo's HTML; from then on nothing moves until the compositor calls __clock.advanceTo(ms).
// Timers, requestAnimationFrame, Date and performance.now run on virtual time; every Web Animation
// (CSS transitions and animations, element.animate) is paused and driven from it; smooth scrolls
// are tweened on it. Errors the page throws are kept in __errors (the engine reports them).
(() => {
  "use strict";
  const RealDate = Date;
  const epoch = RealDate.now();
  const port = new MessageChannel();
  let now = 0; // virtual ms
  let ids = 0;
  let order = 0;
  const timers = new Map(); // id → { id, due, order, fn, args, every }
  let frames = []; // requestAnimationFrame callbacks: [id, fn]
  const errors = (window.__errors = []);
  const report = (e) => errors.push(String(e)); // no stack: its srcdoc line numbers count this script too
  addEventListener("error", (e) => report(e.error || e.message));
  addEventListener("unhandledrejection", (e) => report(e.reason));

  const add = (fn, ms, args, every) => {
    timers.set(++ids, { id: ids, due: now + Math.max(0, +ms || 0), order: order++, fn, args, every });
    return ids;
  };
  window.setTimeout = (fn, ms, ...args) => add(fn, ms, args, 0);
  window.setInterval = (fn, ms, ...args) => add(fn, Math.max(1, +ms || 0), args, Math.max(1, +ms || 0));
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);
  window.requestAnimationFrame = (fn) => (frames.push([++ids, fn]), ids);
  window.cancelAnimationFrame = (id) => void (frames = frames.filter((f) => f[0] !== id));
  window.Date = class extends RealDate {
    constructor(...a) {
      if (a.length) super(...a);
      else super(epoch + now);
    }
    static now() {
      return epoch + now;
    }
  };
  performance.now = () => now;

  /* Smooth scrolls: scroll instantly to learn the target, put the scroll back, tween it. */
  const SCROLL_MS = 450;
  const tweens = new Map(); // element → { x0, y0, x1, y1, at }
  function tween(els, scroll) {
    const from = els.map((e) => [e.scrollLeft, e.scrollTop]);
    scroll();
    els.forEach((e, i) => {
      const [x0, y0] = from[i];
      const x1 = e.scrollLeft;
      const y1 = e.scrollTop;
      if (x0 === x1 && y0 === y1) return;
      e.scrollLeft = x0;
      e.scrollTop = y0;
      tweens.set(e, { x0, y0, x1, y1, at: now });
    });
  }
  const patch = (obj, name, els) => {
    const orig = obj[name];
    obj[name] = function (o, ...rest) {
      const self = this || window; // a bare scrollTo() call
      if (!(o && typeof o === "object" && o.behavior === "smooth")) return orig.call(self, o, ...rest);
      tween(els(self), () => orig.call(self, { ...o, behavior: "instant" }));
    };
  };
  for (const name of ["scroll", "scrollTo", "scrollBy"]) {
    patch(Element.prototype, name, (el) => [el]);
    patch(window, name, () => [document.scrollingElement]);
  }
  patch(Element.prototype, "scrollIntoView", (el) => {
    const up = [];
    for (let e = el.parentElement; e; e = e.parentElement) up.push(e);
    return up;
  });

  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
  const seen = new WeakMap(); // animation → virtual ms when first seen
  function sync() {
    for (const [e, w] of tweens) {
      const p = Math.min(1, (now - w.at) / SCROLL_MS);
      e.scrollLeft = w.x0 + (w.x1 - w.x0) * ease(p);
      e.scrollTop = w.y0 + (w.y1 - w.y0) * ease(p);
      if (p === 1) tweens.delete(e);
    }
    // getAnimations() flushes style, so transitions started by the last callback exist by now.
    for (const a of document.getAnimations()) {
      try {
        if (a.playState === "finished") continue;
        if (!seen.has(a)) {
          seen.set(a, now);
          a.pause();
        }
        const t = (now - seen.get(a)) * a.playbackRate;
        if (t >= (a.effect ? a.effect.getComputedTiming().endTime : Infinity)) a.finish();
        else a.currentTime = t;
      } catch (e) {
        report(e);
      }
    }
  }

  // One real macrotask: every microtask the last callback queued has run when it resolves.
  const drain = () =>
    new Promise((r) => {
      port.port1.onmessage = () => r();
      port.port2.postMessage(0);
    });
  const call = (fn, args) => {
    try {
      if (typeof fn === "function") fn(...args);
    } catch (e) {
      report(e);
    }
  };

  /** Fires every timer due by `target` (virtual ms) in due order, then one animation frame. */
  async function advanceTo(target) {
    const frame = target > now; // advanceTo(now) only runs what is due, no animation frame
    for (let n = 0; ; n++) {
      let next = null;
      for (const t of timers.values()) if (t.due <= target && (!next || t.due < next.due || (t.due === next.due && t.order < next.order))) next = t;
      if (!next) break;
      if (n > 10000) throw new Error("the page's timers keep firing (over 10000 callbacks in one frame): a zero-delay loop?");
      now = Math.max(now, next.due);
      if (next.every) Object.assign(next, { due: next.due + next.every, order: order++ });
      else timers.delete(next.id);
      call(next.fn, next.args);
      await drain();
      sync();
    }
    now = Math.max(now, target);
    sync();
    if (!frame) return;
    const due = frames;
    frames = [];
    for (const [, fn] of due) call(fn, [now]);
    await drain();
    sync();
  }

  window.__clock = { now: () => now, advanceTo };
})();
