/* Replix compositor. A W×H black frame; inside it the demo's 1280×800 stage, scaled to fit and
 * centred (letterbox), in a same-origin iframe whose time is virtual (clock.js); auto zoom moves the
 * stage inside the letterbox rect; the caption layer is in frame coordinates on top. The render
 * engine (src/main/render/index.ts) drives it:
 *
 *   __frame.setup(W, H, options) → the letterbox rect { x, y, w, h }
 *   __frame.load(html, captionText)   (re)loads the demo and waits until its play() started
 *   __frame.probe(limitMs) → { timeline, done, errors }   plays to the end, 1/30 s per step
 *   __frame.show(i, { rect, cap }, mark)   frame i: zoom to `rect` (stage px), caption `cap` ({ text, alpha } or null)
 */
(() => {
  "use strict";

  const SW = 1280;
  const SH = 800;
  const FPS = 30;
  const $ = (id) => document.getElementById(id);
  const stage = $("stage");
  const caps = $("caps");
  const row = caps.firstElementChild;
  const capBox = row.firstElementChild;
  const capText = capBox.firstElementChild;
  const px = (v) => `${v}px`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let scale = 1; // letterbox: stage px → frame px
  let start = 0; // virtual ms when play() started
  let cur = 0; // frame index the demo's clock is at

  /* ---------------- fonts (the caption fonts, bundled in fonts/) ---------------- */

  const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
  const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
  const FONTS = {
    Inter: ["inter-{s}-wght-normal.woff2", "100 900"],
    "JetBrains Mono": ["jetbrains-mono-{s}-wght-normal.woff2", "100 800"],
    Nunito: ["nunito-{s}-wght-normal.woff2", "200 1000"],
    Oswald: ["oswald-{s}-wght-normal.woff2", "200 700"],
    "DM Serif Display": ["dm-serif-display-{s}-400-normal.woff2", "400"],
  };
  const CAPTION_FAMILY = {
    sans: '"Inter", sans-serif',
    serif: '"DM Serif Display", Georgia, serif',
    mono: '"JetBrains Mono", monospace',
    rounded: '"Nunito", sans-serif',
    condensed: '"Oswald", "Arial Narrow", sans-serif',
  };
  {
    const st = document.createElement("style");
    st.textContent = Object.entries(FONTS)
      .flatMap(([family, [file, weight]]) =>
        [["latin", LATIN], ["latin-ext", LATIN_EXT]].map(
          ([sub, range]) => `@font-face{font-family:"${family}";src:url("fonts/${file.replace("{s}", sub)}") format("woff2");font-weight:${weight};font-style:normal;font-display:block;unicode-range:${range}}`,
        ),
      )
      .join("\n");
    document.head.appendChild(st);
  }

  /* ---------------- captions (lib/captions.ts, sizes × k) ---------------- */

  function rgba(hex, alpha) {
    const h = String(hex || "#000000").replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16) || 0;
    return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha})`;
  }
  const isDark = (hex) => {
    const n = parseInt(String(hex || "#ffffff").replace("#", "").padEnd(6, "0").slice(0, 6), 16) || 0;
    return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90;
  };

  function captionStyles(c, k) {
    const size = Math.max(10, (Number(c.captionSize) || 28) * k);
    const a = (c.captionFillOpacity ?? 60) / 100;
    const color = c.captionColor || "#ffffff";
    const fill = c.captionFillColor || "#000000";
    const upper = c.captionCase === "upper";
    const text = {
      fontFamily: CAPTION_FAMILY[c.captionFont] || CAPTION_FAMILY.sans,
      fontWeight: String(c.captionWeight || 500),
      fontSize: px(size),
      color,
      textTransform: upper ? "uppercase" : "none",
      letterSpacing: upper ? "0.04em" : "normal",
    };
    const box = {};
    const pad = `${8 * k}px ${12 * k}px`;
    switch (c.captionFill) {
      case "solid":
        Object.assign(box, { background: rgba(fill, a), padding: pad, borderRadius: px(6 * k) });
        break;
      case "glass":
        Object.assign(box, {
          background: rgba("#16161a", Math.max(0.12, a * 0.8)),
          backdropFilter: `blur(${14 * k}px) saturate(160%)`,
          border: `${k}px solid ${rgba("#ffffff", 0.22)}`,
          boxShadow: `inset 0 ${k}px 0 rgb(255 255 255 / 0.18), 0 ${8 * k}px ${24 * k}px rgb(0 0 0 / 0.3)`,
          padding: pad,
          borderRadius: px(12 * k),
        });
        if (!isDark(color)) text.textShadow = `0 ${k}px ${2 * k}px rgb(0 0 0 / 0.35)`;
        break;
      case "highlight":
        Object.assign(text, {
          background: rgba(fill, Math.max(a, 0.2)),
          padding: "0.08em 0.35em",
          borderRadius: px(6 * k),
          boxDecorationBreak: "clone",
          webkitBoxDecorationBreak: "clone",
          lineHeight: "1.55",
        });
        break;
      case "outline":
        Object.assign(text, { webkitTextStroke: `${Math.max(1.5 * k, size / 12)}px ${fill}`, paintOrder: "stroke fill" });
        break;
      default:
        if (!isDark(color)) text.textShadow = `0 0 ${k}px rgb(0 0 0), 0 0 ${2 * k}px rgb(0 0 0 / 0.85), 0 ${k}px ${3 * k}px rgb(0 0 0 / 0.7), 0 0 ${14 * k}px rgb(0 0 0 / 0.45)`;
    }
    return { box, text };
  }

  /* ---------------- the demo ---------------- */

  function setup(W, H, o) {
    Object.assign($("frame").style, { width: px(W), height: px(H) });
    $("mark").style.top = px(H);
    scale = Math.min(W / SW, H / SH);
    const w = Math.round(SW * scale);
    const h = Math.round(SH * scale);
    const box = { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
    // Rounded like the skeleton's #stage, so its page background never shows in the corners.
    Object.assign($("clip").style, { left: px(box.x), top: px(box.y), width: px(w), height: px(h), borderRadius: px(14 * scale) });
    // Caption size scales with the frame's short side, as in the app's preview.
    const st = captionStyles(o, Math.min(W, H) / 540);
    Object.assign(capBox.style, st.box);
    Object.assign(capText.style, st.text);
    row.className = `cap-row ${["top", "middle", "bottom"].includes(o.captionPosition) ? o.captionPosition : "bottom"}`;
    caps.style.transform = `translate(${Number(o.captionX) || 0}%, ${Number(o.captionY) || 0}%)`;
    return box;
  }

  /** Waits until the demo has every font face it uses and its images decoded. */
  async function settle(doc) {
    const win = doc.defaultView;
    const used = new Set();
    for (const el of doc.querySelectorAll("body *")) {
      const cs = win.getComputedStyle(el);
      used.add(`${cs.fontStyle} ${cs.fontWeight} 16px ${cs.fontFamily}`);
    }
    const text = doc.body ? doc.body.textContent : "";
    await Promise.all([...used].map((f) => doc.fonts.load(f, text).catch(() => null)));
    await doc.fonts.ready;
    await Promise.all([...doc.images].map((img) => img.decode().catch(() => null)));
  }

  const firstError = (win) => (win.__errors && win.__errors.length ? ` (page error: ${win.__errors[0]})` : "");

  async function load(html, captionText) {
    cur = 0;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("the demo page did not load within 20 s")), 20000);
      stage.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      stage.srcdoc = html;
    });
    const win = stage.contentWindow;
    await settle(stage.contentDocument);
    if (captionText) await document.fonts.load(`${capText.style.fontWeight} 32px ${capText.style.fontFamily}`, captionText).catch(() => null);
    // play() starts on document.fonts.ready, without virtual time passing.
    for (const until = Date.now() + 20000; ; await sleep(20)) {
      await win.__clock.advanceTo(win.__clock.now());
      if (win.__timeline && win.__timeline.started) break;
      if (Date.now() > until) throw new Error(`the demo never started: window.__timeline.started was not set within 20 s${firstError(win)}`);
    }
    start = win.__clock.now();
  }

  async function to(i) {
    const clock = stage.contentWindow.__clock;
    while (cur < i) await clock.advanceTo(start + (++cur * 1000) / FPS);
  }

  async function probe(limitMs) {
    const win = stage.contentWindow;
    while (!win.__demoDone && (cur * 1000) / FPS < limitMs) await to(cur + 1);
    const done = !!win.__demoDone;
    const at = Math.round(win.__clock.now() - start) / 1000;
    const tl = win.__timeline;
    return {
      done,
      errors: win.__errors.map(String),
      timeline: {
        duration: done ? tl.duration : at,
        captions: tl.captions.map((c) => ({ text: String(c.text), start: c.start, end: c.end == null ? at : c.end })),
        pointer: tl.pointer,
      },
    };
  }

  async function show(i, view, mark) {
    await to(i);
    const { rect, cap } = view;
    stage.style.transform = `scale(${(scale * SW) / rect.w}) translate(${-rect.x}px, ${-rect.y}px)`;
    caps.style.opacity = cap ? String(cap.alpha) : "0";
    if (cap) capText.textContent = cap.text;
    $("mark").style.background = `rgb(${mark & 255} ${(mark >> 8) & 255} ${(mark >> 16) & 255})`;
  }

  window.__frame = { setup, load, probe, show };
})();
