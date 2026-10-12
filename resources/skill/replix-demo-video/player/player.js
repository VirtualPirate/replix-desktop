/* Replix film player.
 *
 * Plays a film spec (film.json, see reference/film-spec.md) over HTML views shown in srcdoc
 * iframes. Mirrors the in-app preview (src/components/workspace/preview.tsx) exactly and adds
 * granular `steps`. renderAt(t) is a pure function of t: every style, typed character and scroll
 * offset is recomputed from t, so frames can be rendered in any order.
 *
 *   window.__film.load(spec, viewHtmlById, { marker }) → Promise<{ duration, clicks, warnings }>
 *   window.__film.renderAt(t)        draw the frame at t seconds
 *   window.__film.snapshot(html)     show one view at 1280×720 → Promise<TargetBox[]>
 *   window.__film.duration / clicks / warnings
 */
(() => {
  "use strict";

  const STAGE_W = 1280;
  const STAGE_H = 720;
  const SIZES = { "16:9": [1920, 1080], "9:16": [1080, 1920], "1:1": [1080, 1080] };
  const ZOOM = { off: 1, gentle: 1.15, strong: 1.4 };
  // Timing, as in the preview.
  const TRANSITION_S = 0.4;
  const CLICK_AT = 0.4; // share of the (speed-adjusted) action when the default click happens
  const TRAVEL_END = 0.35; // default cursor glide ends here
  const HL_FADE_S = 0.2;
  const RIPPLE_P = 0.12;
  const CALLOUT_AT = 0.45;
  const CALLOUT_FADE = 0.08;
  const END_CARD_AT = 0.55;
  // Steps, in seconds of action (speed applies).
  const TRAVEL_S = 0.9;
  const SWAP_S = 0.15;
  const SCROLL_S = 0.8;
  const TYPE_CPS = 14;
  const CARET_BLINK_S = 0.53;

  const FX_DEFAULTS = {
    zoom: "off", target: "", cursor: false, click: "none", highlight: false, callout: false,
    calloutText: "", calloutPos: "auto", transition: "fade", speed: 1,
  };

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const lerp = (a, b, k) => a + (b - a) * k;
  const px = (v) => `${v}px`;
  const make = (tag, cls, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  };
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  const root = document.getElementById("film");
  const mark = document.getElementById("mark");

  /* ---------------- fonts ---------------- */

  const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
  const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
  const FONTS = {
    sans: ["inter-{s}-wght-normal.woff2", "100 900"],
    mono: ["jetbrains-mono-{s}-wght-normal.woff2", "100 800"],
    rounded: ["nunito-{s}-wght-normal.woff2", "200 1000"],
    condensed: ["oswald-{s}-wght-normal.woff2", "200 700"],
    serif: ["dm-serif-display-{s}-400-normal.woff2", "400"],
  };
  const fontUrl = (file) => new URL(`fonts/${file}`, document.baseURI).href;
  const faces = (family, [file, weight]) =>
    [["latin", LATIN], ["latin-ext", LATIN_EXT]]
      .map(([sub, range]) => `@font-face{font-family:"${family}";src:url("${fontUrl(file.replace("{s}", sub))}") format("woff2");font-weight:${weight};font-style:normal;font-display:block;unicode-range:${range}}`)
      .join("\n");

  // System font names in views resolve to the bundled fonts, so frames look the same on every machine.
  const SANS_ALIASES = ["Inter", "Inter Variable", "-apple-system", "BlinkMacSystemFont", "SF Pro Text", "SF Pro Display", "SF Pro", "Segoe UI", "Helvetica Neue", "Roboto"];
  const MONO_ALIASES = ["JetBrains Mono", "SF Mono", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "Cascadia Mono", "Roboto Mono"];
  const VIEW_CSS = [
    ...SANS_ALIASES.map((f) => faces(f, FONTS.sans)),
    ...MONO_ALIASES.map((f) => faces(f, FONTS.mono)),
    // Determinism: no wall-clock motion inside views. Animations jump to their end state.
    "*,*::before,*::after{transition:none!important;animation-delay:-9999s!important;animation-play-state:paused!important;caret-color:transparent!important}",
    "::-webkit-scrollbar{display:none}",
  ].join("\n");

  const CAPTION_FAMILY = {
    sans: '"Inter", sans-serif',
    serif: '"DM Serif Display", Georgia, serif',
    mono: '"JetBrains Mono", monospace',
    rounded: '"Nunito", sans-serif',
    condensed: '"Oswald", "Arial Narrow", sans-serif',
  };
  {
    const st = document.createElement("style");
    st.textContent = [
      faces("Inter", FONTS.sans), faces("JetBrains Mono", FONTS.mono), faces("Nunito", FONTS.rounded),
      faces("Oswald", FONTS.condensed), faces("DM Serif Display", FONTS.serif),
    ].join("\n");
    document.head.appendChild(st);
  }

  function injectView(html) {
    const tag = `<style data-replix>${VIEW_CSS}</style>`;
    for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
      const m = re.exec(html);
      if (m) return html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length);
    }
    return tag + html;
  }

  function loadFrame(frame, html) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("a view took more than 20s to load")), 20000);
      frame.addEventListener("load", () => { clearTimeout(timer); resolve(); }, { once: true });
      frame.setAttribute("sandbox", "allow-same-origin"); // no scripts inside views; the player can reach in
      frame.srcdoc = injectView(String(html));
    });
  }

  /** Waits until a laid-out document has its fonts and images ready. */
  async function settle(doc) {
    void doc.body?.offsetHeight;
    // Layout alone doesn't always start the font loads (fonts.ready then resolves at once and, with
    // font-display:block, the text is captured invisible): ask for every face the view uses.
    const win = doc.defaultView;
    const used = new Set();
    for (const el of doc.body ? doc.body.querySelectorAll("*") : []) {
      const cs = win.getComputedStyle(el);
      used.add(`${cs.fontStyle} ${cs.fontWeight} 16px ${cs.fontFamily}`);
    }
    await Promise.all([...used].map((f) => doc.fonts.load(f).catch(() => null)));
    await doc.fonts.ready;
    await Promise.all([...doc.images].map((img) => (img.decode ? img.decode().catch(() => {}) : null)));
  }

  /* ---------------- geometry ---------------- */

  const sel = (id) => `[data-target="${CSS.escape(id)}"]`;
  const CENTER = { x: STAGE_W / 2, y: STAGE_H / 2, w: 0, h: 0 };

  function boxIn(frame, id) {
    const e = frame?.contentDocument?.querySelector(sel(id));
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  const lerpBox = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) });
  const centerOf = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

  function zoomAt(zoom, p) {
    const z = ZOOM[zoom] ?? 1;
    if (z === 1) return 1;
    if (p < 0.4) return 1 + (z - 1) * easeInOut(p / 0.4);
    if (p > 0.85) return 1 + (z - 1) * (1 - easeInOut((p - 0.85) / 0.15));
    return z;
  }

  /** How the 1280×720 stage is fitted (cover) into the frame, cropped around the focus. */
  function fit(w, h, focus) {
    const s = Math.max(w / STAGE_W, h / STAGE_H);
    const sw = STAGE_W * s;
    const sh = STAGE_H * s;
    const tx = Math.min(0, Math.max(w - sw, w / 2 - focus.x * sw));
    const ty = Math.min(0, Math.max(h - sh, h / 2 - focus.y * sh));
    return { s, tx, ty };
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

  /* ---------------- state ---------------- */

  const CURSOR_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2.5 19.5 12l-7 1.6L9 20.5z" fill="#1b1c1a" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  let F = null; // the loaded film

  function sceneAt(t) {
    let start = 0;
    const list = F.scenes;
    for (let i = 0; i < list.length; i++) {
      const end = start + list[i].D;
      if (t < end || i === list.length - 1) return { index: i, local: Math.min(Math.max(0, t - start), list[i].D) };
      start = end;
    }
    return { index: 0, local: 0 };
  }

  /* ---------------- load ---------------- */

  async function load(spec, viewHtml, opts = {}) {
    F = null;
    root.innerHTML = "";
    root.style.transform = "";
    const format = SIZES[spec.format] ? spec.format : "16:9";
    const [W, H] = SIZES[format];
    // Chrome (captions, cursor, callouts) scales with the short side: by height alone, 9:16 captions covered half the frame.
    const K = Math.min(W, H) / 540;
    root.style.width = px(W);
    root.style.height = px(H);
    root.style.setProperty("--k", String(K));
    mark.style.display = opts.marker ? "block" : "none";
    mark.style.top = px(H);

    const warnings = [];
    const fl = { spec, W, H, K, scenes: [], warnings, clicks: [], duration: 0 };
    if (!Array.isArray(spec.scenes) || !spec.scenes.length) throw new Error("film has no scenes");

    let start = 0;
    const loads = [];
    spec.scenes.forEach((raw, i) => {
      const fx = { ...FX_DEFAULTS, ...(raw.fx || {}) };
      const D = Math.max(0.5, Number(raw.duration) || 5);
      const sp = Number(fx.speed) > 0 ? Number(fx.speed) : 1;
      const steps = (Array.isArray(raw.steps) ? raw.steps : [])
        .map((s, k) => ({ ...s, at: clamp01(Number(s.at) || 0), k }))
        .sort((a, b) => a.at - b.at || a.k - b.k);
      const viewIds = [...new Set([raw.view, ...steps.filter((s) => s.do === "view").map((s) => s.view)])].filter(Boolean);
      if (!viewIds.length) throw new Error(`scene ${i + 1} has no view`);
      for (const id of viewIds) if (viewHtml[id] == null) throw new Error(`scene ${i + 1}: view "${id}" is not in film.json "views" (or its file is missing)`);

      const sc = { raw, i, start, D, sp, fx, steps, viewIds, narration: String(raw.narration || "") };
      sc.el = make("div", "scene", root);
      sc.fit = make("div", "fit", sc.el);
      sc.stage = make("div", "stage", sc.fit);
      sc.frames = {};
      for (const id of viewIds) {
        const f = make("iframe", "", sc.stage);
        f.tabIndex = -1;
        loads.push(loadFrame(f, viewHtml[id]));
        sc.frames[id] = f;
      }
      sc.hl = make("div", "hl", sc.stage);
      sc.caret = make("div", "caret", sc.stage);
      sc.cursor = make("div", "cursor", sc.stage);
      sc.ripple = make("span", "ripple", sc.cursor);
      sc.ring = make("span", "ring", sc.cursor);
      sc.cursor.insertAdjacentHTML("beforeend", CURSOR_SVG);
      sc.arrow = sc.cursor.lastElementChild;
      const text = fx.callout ? String(fx.calloutText || "") : "";
      if (text && fx.calloutPos === "auto") {
        sc.calloutA = make("div", "callout-auto", sc.stage);
        sc.calloutA.textContent = text;
      } else if (text) {
        sc.calloutF = make("div", `callout-fixed ${fx.calloutPos === "top" ? "top" : "bottom"}`, sc.el);
        sc.calloutF.textContent = text;
      }
      fl.scenes.push(sc);
      start += D;
    });
    fl.duration = start;

    // Brand, end card, captions.
    const brand = spec.brand || { mode: "none" };
    const mode = brand.mode === "upload" && brand.logo ? "upload" : brand.mode === "none" || !brand.mode ? "none" : "default";
    const name = String(brand.name || spec.product?.name || "");
    if (mode !== "none") {
      const pill = () => {
        const p = make("span", "pill");
        make("span", "mk", p).textContent = (name.trim()[0] || "•").toUpperCase();
        p.appendChild(document.createTextNode(name));
        return p;
      };
      const logo = () => {
        const img = document.createElement("img");
        img.src = brand.logo;
        img.alt = "";
        loads.push(img.decode().catch(() => warnings.push("brand logo could not be loaded")));
        return img;
      };
      fl.brandEl = make("div", "brand", root);
      fl.brandEl.appendChild(mode === "upload" ? logo() : pill());
      fl.endEl = make("div", "endcard", root);
      fl.endEl.appendChild(mode === "upload" ? logo() : pill());
    }

    const cap = spec.captions && typeof spec.captions === "object" ? spec.captions : null;
    if (cap && cap.captions !== false && cap.enabled !== false) {
      const st = captionStyles(cap, K);
      fl.capLayer = make("div", "cap-layer", root);
      fl.capLayer.style.transform = `translate(${Number(cap.captionX) || 0}%, ${Number(cap.captionY) || 0}%)`;
      const row = make("div", `cap-row ${["top", "middle", "bottom"].includes(cap.captionPosition) ? cap.captionPosition : "bottom"}`, fl.capLayer);
      const p = make("p", "", row);
      Object.assign(p.style, st.box);
      fl.capText = make("span", "", p);
      Object.assign(fl.capText.style, st.text);
      fl.capWeight = st.text.fontWeight;
      fl.cues = Array.isArray(cap.cues) ? cap.cues : null; // uploaded subtitles replace narration text
      fl.capFamily = st.text.fontFamily;
    }

    await Promise.all(loads);

    // Lay every scene out once so each view loads the fonts it uses, then wait for them.
    for (const sc of fl.scenes) sc.el.style.display = "block";
    await Promise.all(fl.scenes.flatMap((sc) => Object.values(sc.frames).map((f) => settle(f.contentDocument))));
    const texts = fl.scenes.map((s) => `${s.narration} ${s.fx.calloutText || ""}`).join(" ") + name + (fl.cues || []).map((c) => c.text).join(" ");
    await Promise.all([
      document.fonts.load('400 16px "Inter"', texts),
      document.fonts.load('600 16px "Inter"', texts),
      fl.capFamily ? document.fonts.load(`${fl.capWeight} 32px ${fl.capFamily}`, texts) : null,
    ].map((pr) => pr && pr.catch(() => {})));
    await document.fonts.ready;
    for (const sc of fl.scenes) {
      compile(sc, fl);
      if (sc.calloutA) sc.calloutSize = { w: sc.calloutA.offsetWidth, h: sc.calloutA.offsetHeight };
      sc.el.style.display = "none";
    }
    F = fl;
    renderAt(0);
    await nextFrame();
    return { duration: fl.duration, clicks: fl.clicks, warnings };
  }

  /* ---------------- timeline of one scene ---------------- */

  function compile(sc, fl) {
    const { fx, steps, D, sp } = sc;
    const warn = (m) => fl.warnings.push(`scene ${sc.i + 1}: ${m}`);
    const T = (sec) => sec / D; // action seconds → share of the action
    const has = (view, id) => !!(id && sc.frames[view]?.contentDocument?.querySelector(sel(id)));
    const same = (a, b) => (a && b ? a.view === b.view && a.id === b.id : a === b);
    let view = sc.raw.view;
    const resolve = (id, what) => {
      if (!id) { warn(`${what} step has no target`); return undefined; }
      if (has(view, id)) return { view, id };
      warn(`target "${id}" (${what}) is not in the active view "${view}"`);
      return undefined;
    };

    sc.swaps = []; // { p, from, to }
    sc.cursorSegs = []; // { p0, p1, from: ref|null(start), to: ref|null(center) }
    sc.camSegs = [];
    sc.clicks = []; // { p, ref }
    sc.types = []; // { p0, p1, ref, text }
    sc.scrolls = []; // { p0, p1, view, id, y }
    sc.breaks = []; // focus changes: end highlights, rings and carets

    if (fx.target && !has(view, fx.target)) warn(`fx.target "${fx.target}" is not in view "${view}"`);
    const fxRef = has(view, fx.target) ? { view, id: fx.target } : null;

    if (!steps.length) {
      sc.camStart = fxRef;
      sc.cursorSegs.push({ p0: 0, p1: TRAVEL_END, from: undefined, to: fxRef });
      sc.clicks.push({ p: CLICK_AT, ref: fxRef });
    } else {
      sc.camStart = fxRef;
      let cur; // cursor ref; undefined = start point
      let cam = fxRef;
      let prevAt = 0;
      let segEnd = 0;
      steps.forEach((s, k) => {
        const next = k + 1 < steps.length ? steps[k + 1].at : 1;
        if (s.do === "view") {
          if (!sc.frames[s.view]) warn(`view step: unknown view "${s.view}"`);
          else if (s.view !== view) {
            sc.swaps.push({ p: s.at, from: view, to: s.view });
            view = s.view;
            sc.breaks.push(s.at);
          }
        } else if (s.do === "move" || s.do === "click") {
          const r = resolve(s.target, s.do);
          if (!r) return;
          if (!cam && !sc.camStart) sc.camStart = r;
          if (s.do === "move") {
            const p1 = Math.max(s.at, Math.min(s.at + T(TRAVEL_S), next));
            sc.cursorSegs.push({ p0: s.at, p1, from: cur, to: r });
            if (!same(cam, r)) sc.camSegs.push({ p0: s.at, p1, from: cam, to: r });
            segEnd = p1;
          } else {
            if (cur === undefined || !same(cur, r)) {
              const p0 = Math.min(s.at, Math.max(prevAt, segEnd, s.at - T(TRAVEL_S)));
              sc.cursorSegs.push({ p0, p1: s.at, from: cur, to: r });
              if (!same(cam, r)) sc.camSegs.push({ p0, p1: s.at, from: cam, to: r });
            }
            segEnd = s.at;
            sc.clicks.push({ p: s.at, ref: r });
          }
          cur = r;
          cam = r;
          sc.breaks.push(s.at);
        } else if (s.do === "type") {
          const r = resolve(s.target, "type");
          if (!r) return;
          const text = String(s.text ?? "");
          const p1 = Math.max(s.at, Math.min(s.at + T(text.length / TYPE_CPS), next));
          sc.types.push({ p0: s.at, p1, ref: r, text });
          const tr = { ...r, text }; // the camera frames the typed text, not the whole field
          if (!cam && !sc.camStart) sc.camStart = tr;
          else if (!same(cam, r)) sc.camSegs.push({ p0: s.at, p1: Math.max(s.at, Math.min(s.at + T(TRAVEL_S), next)), from: cam, to: tr });
          cam = tr;
        } else if (s.do === "scroll") {
          if (s.target && !has(view, s.target)) { warn(`scroll target "${s.target}" is not in view "${view}"`); return; }
          sc.scrolls.push({ p0: s.at, p1: Math.max(s.at, Math.min(s.at + T(SCROLL_S), next)), view, id: s.target || null, y: Number(s.y) || 0 });
        } else {
          warn(`unknown step "${s.do}" (use move, click, view, type, scroll)`);
          return;
        }
        prevAt = s.at;
      });
    }

    // Originals of everything a type step changes, so any t can be drawn.
    sc.typeNodes = new Map();
    for (const ty of sc.types) {
      const e = sc.frames[ty.ref.view].contentDocument.querySelector(sel(ty.ref.id));
      if (sc.typeNodes.has(e)) continue;
      if (e.tagName === "INPUT" || e.tagName === "TEXTAREA") sc.typeNodes.set(e, { input: e, original: e.value });
      else {
        const walker = e.ownerDocument.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        let node = null;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.data.trim()) node = n;
        if (!node) node = e.appendChild(e.ownerDocument.createTextNode(""));
        sc.typeNodes.set(e, { node, original: node.data });
      }
      ty.el = e;
    }
    for (const ty of sc.types) ty.el = ty.el || sc.frames[ty.ref.view].contentDocument.querySelector(sel(ty.ref.id));

    // Click sounds: clicks of a visible cursor (the default click only when an effect is set).
    if (fx.cursor && (steps.length || fx.click !== "none")) for (const c of sc.clicks) fl.clicks.push(+(sc.start + (c.p * D) / sp).toFixed(3));
  }

  /* ---------------- draw ---------------- */

  function viewState(sc, p) {
    let active = sc.raw.view;
    let under = null;
    let fade = 1;
    for (const sw of sc.swaps) {
      if (p < sw.p) break;
      active = sw.to;
      const k = (p - sw.p) / (SWAP_S / sc.D);
      if (k < 1) { under = sw.from; fade = easeInOut(clamp01(k)); } else { under = null; fade = 1; }
    }
    return { active, under, fade };
  }

  function boxOf(sc, ref) {
    if (!ref) return CENTER;
    if (ref.text != null) return textBox(sc.frames[ref.view], ref.id, ref.text) || CENTER;
    return boxIn(sc.frames[ref.view], ref.id) || CENTER;
  }

  // A canvas of the view's own document, so its font aliases apply when measuring text.
  const measureCtx = (doc) => (doc.__rxCtx ||= doc.createElement("canvas").getContext("2d"));

  /** Where `text` sits once typed into the target: from its content edge, at most the field width. */
  function textBox(frame, id, text) {
    const e = frame?.contentDocument?.querySelector(sel(id));
    if (!e) return null;
    const r = e.getBoundingClientRect();
    const cs = e.ownerDocument.defaultView.getComputedStyle(e);
    const ctx = measureCtx(e.ownerDocument);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const x = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
    return { x, y: r.top, w: Math.max(1, Math.min(ctx.measureText(text).width, r.right - x)), h: r.height };
  }

  /** Position along a list of glides at p (refs resolve to live boxes). */
  function pathAt(sc, segs, startBox, p) {
    let box = startBox;
    for (const s of segs) {
      if (p < s.p0) break;
      const to = boxOf(sc, s.to);
      if (p >= s.p1) { box = to; continue; }
      const from = s.from === undefined ? startBox : boxOf(sc, s.from);
      box = lerpBox(from, to, easeInOut(clamp01((p - s.p0) / (s.p1 - s.p0 || 1))));
      break;
    }
    return box;
  }

  const nextBreak = (sc, p) => sc.breaks.find((b) => b > p);

  function drawScene(sc, p, local) {
    const { fx, D, sp } = sc;
    const W = F.W;
    const H = F.H;

    // 1. DOM writes inside the views: which view shows, scroll offsets, typed text.
    const vs = viewState(sc, p);
    for (const [id, f] of Object.entries(sc.frames)) {
      const on = id === vs.active || id === vs.under;
      f.style.visibility = on ? "visible" : "hidden";
      f.style.zIndex = id === vs.active ? "2" : "1";
      f.style.opacity = id === vs.active ? String(vs.fade) : "1";
    }
    if (sc.scrolls.length) {
      const pos = new Map(); // scroller → { y, base, s }
      for (const s of sc.scrolls) {
        const key = `${s.view}\u0000${s.id || ""}`;
        const cur = pos.get(key) ?? { y: 0, base: 0, s };
        if (p >= s.p0) {
          const y = lerp(cur.base, s.y, easeInOut(clamp01((p - s.p0) / (s.p1 - s.p0 || 1))));
          pos.set(key, { y, base: s.y, s });
        } else pos.set(key, cur);
      }
      for (const { y, s } of pos.values()) {
        const doc = sc.frames[s.view].contentDocument;
        const e = s.id ? doc.querySelector(sel(s.id)) : doc.scrollingElement;
        if (e) e.scrollTop = y;
      }
    }
    let caretTy = null;
    if (sc.types.length) {
      for (const [, o] of sc.typeNodes) if (o.input) o.input.value = o.original; else o.node.data = o.original;
      for (const ty of sc.types) {
        if (p < ty.p0) continue;
        const n = Math.round(ty.text.length * clamp01((p - ty.p0) / (ty.p1 - ty.p0 || 1)));
        const o = sc.typeNodes.get(ty.el);
        if (o.input) o.input.value = ty.text.slice(0, n); else o.node.data = ty.text.slice(0, n);
        const end = nextBreak(sc, ty.p0);
        caretTy = end === undefined || p < end ? ty : caretTy;
      }
    }

    // 2. Measure (one layout).
    const camBox = pathAt(sc, sc.camSegs, boxOf(sc, sc.camStart), p);
    const firstTo = sc.cursorSegs.length ? boxOf(sc, sc.cursorSegs[0].to) : camBox;
    const fc = { x: centerOf(firstTo).x / STAGE_W, y: centerOf(firstTo).y / STAGE_H };
    const startBox = { x: Math.min(0.92, fc.x + 0.22) * STAGE_W, y: Math.min(0.94, fc.y + 0.3) * STAGE_H, w: 0, h: 0 };
    const cursorBox = pathAt(sc, sc.cursorSegs, startBox, p);
    const click = [...sc.clicks].reverse().find((c) => p >= c.p);
    const clickBox = click && click.ref ? boxIn(sc.frames[click.ref.view], click.ref.id) : null;
    let caret = null;
    if (caretTy) caret = caretRect(caretTy, sc.typeNodes.get(caretTy.el));

    // 3. Frame the stage.
    const fcen = centerOf(camBox);
    const focus = { x: clamp01(fcen.x / STAGE_W), y: clamp01(fcen.y / STAGE_H) };
    const { s, tx, ty } = fit(W, H, focus);
    const z = zoomAt(fx.zoom, p);
    const fxPx = focus.x * STAGE_W;
    const fyPx = focus.y * STAGE_H;
    sc.fit.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    sc.stage.style.transform = `scale(${z})`;
    sc.stage.style.transformOrigin = `${fxPx}px ${fyPx}px`;
    const inv = F.K / (s * z); // overlay sizes constant on screen at any scale

    // Highlight: from the click until the focus moves on (or the scene ends).
    let hl = 0;
    if (fx.highlight && click && clickBox) {
      const end = nextBreak(sc, click.p);
      const endLocal = end === undefined ? D : (end * D) / sp;
      hl = clamp01((local - (click.p * D) / sp) / HL_FADE_S) * clamp01((endLocal - local) / HL_FADE_S);
    }
    if (hl > 0) {
      const pad = 4 * inv;
      Object.assign(sc.hl.style, {
        display: "block", left: px(clickBox.x - pad), top: px(clickBox.y - pad), width: px(clickBox.w + 2 * pad), height: px(clickBox.h + 2 * pad),
        borderRadius: px(8 * inv), outlineWidth: px(2 * inv), opacity: String(hl),
      });
    } else sc.hl.style.display = "none";

    // Cursor, ripple and ring.
    if (fx.cursor) {
      const c = centerOf(cursorBox);
      sc.cursor.style.display = "block";
      sc.cursor.style.left = px(c.x);
      sc.cursor.style.top = px(c.y);
      sc.arrow.setAttribute("width", String(22 * inv));
      sc.arrow.setAttribute("height", String(22 * inv));
      const r = click ? (p - click.p) / RIPPLE_P : 1;
      if (click && fx.click === "ripple" && r < 1) {
        sc.ripple.style.display = "block";
        sc.ripple.style.transform = `scale(${0.2 + r})`;
        sc.ripple.style.opacity = String(1 - r);
      } else sc.ripple.style.display = "none";
      const moving = click && sc.cursorSegs.some((g) => g.p0 > click.p && p >= g.p0);
      if (click && fx.click === "ring" && !moving) {
        sc.ring.style.display = "block";
        sc.ring.style.opacity = String(0.35 + 0.65 * (0.5 + 0.5 * Math.sin((p - click.p) * 40)));
      } else sc.ring.style.display = "none";
    } else sc.cursor.style.display = "none";

    // Caret while typing (solid), then blinking until the focus moves on.
    if (caret) {
      const typing = p < caretTy.p1;
      const on = typing || Math.floor((local - (caretTy.p1 * D) / sp) / CARET_BLINK_S) % 2 === 0;
      Object.assign(sc.caret.style, { display: on ? "block" : "none", left: px(caret.x), top: px(caret.y), height: px(caret.h), background: caret.color });
    } else sc.caret.style.display = "none";

    // Callouts.
    const co = fx.callout && fx.calloutText ? clamp01((p - CALLOUT_AT) / CALLOUT_FADE) : 0;
    if (sc.calloutA) {
      if (co > 0) {
        // Visible part of the stage, in stage px.
        const vx0 = fxPx + ((0 - tx) / s - fxPx) / z;
        const vx1 = fxPx + ((W - tx) / s - fxPx) / z;
        const vy0 = fyPx + ((0 - ty) / s - fyPx) / z;
        const { w, h } = sc.calloutSize;
        const m = 12 * inv;
        // Same place as the preview (centred above the focus); kept inside the visible frame.
        const left = w + 2 * m < vx1 - vx0 ? clamp(fxPx, vx0 + m + w / 2, vx1 - m - w / 2) : fxPx;
        let top = (camBox.w ? camBox.y : fyPx) - 16 + (1 - co) * 12;
        let below = false;
        if (top - h < vy0) { below = true; top = (camBox.w ? camBox.y + camBox.h : fyPx) + 16 - (1 - co) * 12; }
        Object.assign(sc.calloutA.style, {
          display: "block", left: px(left), top: px(top), opacity: String(co), transform: below ? "translate(-50%, 0)" : "translate(-50%, -100%)",
        });
      } else sc.calloutA.style.display = "none";
    }
    if (sc.calloutF) {
      if (co > 0) {
        sc.calloutF.style.display = "block";
        sc.calloutF.style.opacity = String(co);
        sc.calloutF.style.transform = `translate(-50%, ${(1 - co) * 8 * F.K}px)`;
      } else sc.calloutF.style.display = "none";
    }
  }

  function caretRect(ty, o) {
    const win = ty.el.ownerDocument.defaultView;
    const cs = win.getComputedStyle(ty.el);
    const fontSize = parseFloat(cs.fontSize) || 16;
    if (o.input) {
      const r = ty.el.getBoundingClientRect();
      const ctx = measureCtx(ty.el.ownerDocument);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const x = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + ctx.measureText(ty.el.value).width;
      const h = fontSize * 1.25;
      return { x: Math.min(x, r.right - 4), y: r.top + (r.height - h) / 2, h, color: cs.color };
    }
    const range = ty.el.ownerDocument.createRange();
    range.selectNodeContents(o.node);
    range.collapse(false);
    let rect = [...range.getClientRects()].pop();
    if (!rect || (!rect.height && !rect.x)) {
      const r = ty.el.getBoundingClientRect();
      rect = { left: r.left + parseFloat(cs.paddingLeft), top: r.top + (r.height - fontSize * 1.25) / 2, height: fontSize * 1.25 };
    }
    const pcs = win.getComputedStyle(o.node.parentElement || ty.el);
    return { x: (rect.left ?? rect.x) + 1, y: rect.top, h: rect.height || fontSize * 1.25, color: pcs.color };
  }

  function renderAt(t) {
    if (!F) return;
    t = clamp(Number(t) || 0, 0, F.duration);
    const { index, local } = sceneAt(t);
    const list = F.scenes;
    const sc = list[index];
    const p = clamp01((local * sc.sp) / sc.D);
    const prev = index > 0 ? list[index - 1] : null;
    const q = clamp01(local / TRANSITION_S);
    const tr = prev && q < 1 ? prev.fx.transition : "cut";

    for (const o of list) {
      const on = o === sc || (o === prev && tr !== "cut");
      o.el.style.display = on ? "block" : "none";
      o.el.style.opacity = "";
      o.el.style.transform = "";
      o.el.style.zIndex = "";
    }
    drawScene(sc, p, local);
    if (tr !== "cut") {
      drawScene(prev, 1, prev.D);
      const e = easeInOut(q);
      if (tr === "fade") { prev.el.style.opacity = String(1 - q); prev.el.style.zIndex = "2"; sc.el.style.zIndex = "1"; }
      if (tr === "slide") {
        sc.el.style.transform = `translateX(${(1 - e) * 100}%)`;
        prev.el.style.transform = `translateX(${-e * 100}%)`;
        sc.el.style.zIndex = "2";
      }
      if (tr === "zoom") { sc.el.style.opacity = String(q); sc.el.style.transform = `scale(${1.1 - 0.1 * q})`; sc.el.style.zIndex = "2"; }
    }

    const last = index === list.length - 1;
    if (F.endEl) {
      const on = last && p > END_CARD_AT;
      F.endEl.style.display = on ? "grid" : "none";
      F.endEl.style.opacity = String(clamp01((p - END_CARD_AT) / 0.1));
    }
    if (F.capText) {
      const text = F.cues ? (F.cues.find((c) => t >= c.start && t < c.end)?.text ?? "") : sc.narration;
      F.capLayer.style.display = text ? "block" : "none";
      if (F.capText.textContent !== text) F.capText.textContent = text;
      // A bottom callout sits above the captions instead of under them (the preview overlaps them).
      for (const o of [sc, prev]) {
        const c = o?.calloutF;
        if (!text || !c || c.style.display !== "block" || !c.classList.contains("bottom")) continue;
        const rr = root.getBoundingClientRect();
        const capTop = ((F.capText.parentElement.getBoundingClientRect().top - rr.top) * F.H) / rr.height;
        const lift = Math.max(0, F.H * 0.84 - (capTop - 12 * F.K));
        if (lift) c.style.transform = `${c.style.transform} translateY(${-lift}px)`;
      }
    }
  }

  /** Paints the frame number into the marker row (capture mode). */
  function setMark(n) {
    mark.style.background = `rgb(${n & 255} ${(n >> 8) & 255} ${(n >> 16) & 255})`;
  }

  /* ---------------- snapshot (analysis) ---------------- */

  async function snapshot(html) {
    F = null;
    root.innerHTML = "";
    root.style.transform = "";
    root.style.width = px(STAGE_W);
    root.style.height = px(STAGE_H);
    mark.style.display = "none";
    const f = make("iframe", "", root);
    Object.assign(f.style, { position: "absolute", left: "0", top: "0", width: px(STAGE_W), height: px(STAGE_H), border: "0", display: "block", background: "#fff" });
    await loadFrame(f, html);
    await settle(f.contentDocument);
    const seen = new Set();
    const boxes = [];
    for (const e of f.contentDocument.querySelectorAll("[data-target]")) {
      const id = e.getAttribute("data-target");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const r = e.getBoundingClientRect();
      const label = (e.getAttribute("data-label") || e.getAttribute("aria-label") || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40);
      const round = (v) => Math.round(v * 10) / 10;
      boxes.push({ id, label, x: round(r.left), y: round(r.top), w: round(r.width), h: round(r.height) });
    }
    await nextFrame();
    return boxes;
  }

  window.__film = {
    load,
    renderAt,
    snapshot,
    mark: setMark,
    get duration() { return F ? F.duration : 0; },
    get clicks() { return F ? F.clicks : []; },
    get warnings() { return F ? F.warnings : []; },
  };

  /* ---------------- realtime mode: player.html?film=<url>[&format=9:16] ---------------- */

  const params = new URLSearchParams(location.search);
  if (params.get("film")) {
    (async () => {
      const hud = document.getElementById("hud");
      hud.hidden = false;
      try {
        const url = new URL(params.get("film"), location.href);
        const spec = await (await fetch(url)).json();
        if (params.get("format")) spec.format = params.get("format");
        const views = {};
        for (const [id, p] of Object.entries(spec.views || {})) views[id] = await (await fetch(new URL(p, url))).text();
        const info = await load(spec, views);
        if (info.warnings.length) console.warn(info.warnings.join("\n"));
        const scale = () => { root.style.transform = `scale(${Math.min(innerWidth / F.W, innerHeight / F.H)})`; };
        scale();
        addEventListener("resize", scale);
        let t = 0;
        let playing = false;
        let last = 0;
        const tick = (now) => {
          if (playing) { t += (now - last) / 1000; if (t >= F.duration) { t = F.duration; playing = false; } }
          last = now;
          renderAt(t);
          hud.textContent = `${t.toFixed(1)}s / ${F.duration.toFixed(1)}s · Space play/pause · ←/→ seek`;
          requestAnimationFrame(tick);
        };
        addEventListener("keydown", (e) => {
          if (e.code === "Space") { e.preventDefault(); if (!playing && t >= F.duration) t = 0; playing = !playing; }
          if (e.code === "ArrowRight") t = Math.min(F.duration, t + 1);
          if (e.code === "ArrowLeft") t = Math.max(0, t - 1);
          if (e.code === "Home") t = 0;
        });
        requestAnimationFrame((now) => { last = now; tick(now); });
      } catch (err) {
        hud.textContent = `Could not load the film: ${err.message}`;
      }
    })();
  }
})();
