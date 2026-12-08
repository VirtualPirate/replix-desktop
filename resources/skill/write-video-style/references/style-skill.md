# The generated skill

`<out>/skill/create-custom-demo-video/` is a demo style exactly like the built-in ones in `templates`: Replix runs it
in `make` jobs, with Claude Code or with Codex, on any product. It must work with nothing but its three files.

```
SKILL.md                 what the agent does with a job.json: find the story, read the source, write/edit index.html, verify stills
assets/skeleton.html     placeholder shell + UI token scale + the playback engine that records window.__timeline
scripts/progress.mjs     a verbatim copy of a template's: node scripts/progress.mjs <progress.jsonl> "<label>"
```

## Rules

- **Frontmatter**: `name: create-custom-demo-video` (always this; it is the folder name and the slash command),
  a `description` in the templates' form ("Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes
  (v1) or edits (v2+) one self-playing HTML page in the <job.name> style: <what the film is, beat by beat>. Replix
  renders that page to video and adds the captions, voice, music and format the user picked."), and
  `user-invocable: true`.
- **It is a style of its own.** It names no other style, skill or skill folder (no "Launch", "Kinetic", "Polished",
  "walkthrough", no `create-…-demo-video` but its own), and not the reference video, its maker or its product. It
  calls itself by `job.name`.
- **Its "another style" reply** is exactly: "This demo is in the <job.name> style, and its style can't change. For
  another style, start a new demo and pick that style." A render option (voice, music, captions, format, frame rate,
  auto zoom) gets one or two sentences naming the option in the Tools panel.
- **The same job contract as the templates**, copied from the closest one and adapted only where the style differs:
  the job table (`style` is this style's id), reference images, render options are the app's, the reply rule, what
  the agent can do (the Claude Code and the Codex tool rules, word for word: Codex has `apply_patch`, `rg`, a
  sandbox, and runs `tools.timeline`/`tools.frames` with a 10-minute timeout), the headless rule, self-contained page,
  progress labels, v1 and v2+ steps, `tools.image` for images, verify by looking with `tools.timeline` and
  `tools.frames`, the conventions (1280×800 stage, scenes at 1200×750, consistent derived sample data, images, fonts,
  same run every time, render cost, the captions' band) and the two rules (every screen a transcription of the real
  UI; every word on screen true).
- **Sound**: only effects from the existing list (swish, whoosh, pop, press, chime, sparkle, ting, glint, key, count,
  impact, riser, boom, puff, cheer, snap, typing, blip, hiss, tick), cued by the engine where the audio report puts them, or none. No new sounds,
  no music, no voice, no `<audio>`: music and voice are the user's options.
- **Measured**: every duration, easing, size and colour in the engine comes from `design.md`, which comes from the
  reports.

## The generated SKILL.md

Model it section by section on the closest template's, rewriting each for this style:

1. Opening: what the agent writes; what this style is, in two or three sentences of what the viewer sees; the two
   rules.
2. The job (table, reference images, render options, the reply rule, what you can do, self-contained page).
3. Report progress: the rule and example labels for v1 and v2+ (sentence case, no file names).
4. v1: find the story (what the film needs from the product, in its own words), read the source for every screen,
   fit the skeleton (the `REPLACE:` table: title, `PRODUCT`, `NAV`, `TOPBAR`, `:root` tokens, `ICONS`, fonts, and
   what to do when `--brand` is near-white, grey or near-black), write the scenes, write `play()`, verify.
5. v2 and later: edit the latest version, smallest change, keep the length.
6. The film: the acts with each one's share of the length, what is on screen, the calls; what to drop or repeat for
   shorter or longer cuts; the copy rules (words per line, characters, the emphasis grammar).
7. Engine API: one row per call: what the beat is, its options, and **the time it takes in ms, computed from the
   code**. Then what is automatic, and the pointer rules (click only what the real user clicks, only inside the
   stage, the hold before the first click).
8. Motion language: what the engine does, so the agent composes with it; what never to transform by hand.
9. Length: target ±10 %, the Auto range (the one in `style.json`), retiming for an empty prompt, the holds.
10. Captions: how many, how long, the hold rule (≥ 1.2 s + 0.45 s per word), where to be silent, readability on
    this style's backgrounds.
11. Verify by looking: timeline, 10–18 stills at this style's key moments, what to check in each.
12. Conventions and Pitfalls: the templates' ones that apply, plus this engine's own (what to lift or isolate, poses
    that crop, ids that get cloned, too many words, invented copy, editing the wrong file).

If the style shows content the screens don't (terminal commands, code, logs, numbers), the SKILL.md says where it
comes from (the README, `package.json` `bin` and `scripts`, the docs) and what to do for a product without it, or the
agent invents it.

## Engine rules

- One call per beat, each awaiting its own duration; holds are `wait(ms)`. Document every call's cost in ms in the
  SKILL.md API table, computed from the code.
- Keep the shared API names and signatures: `scene(n)`, `say(text)`, `hush()`, `tap(sel, ms)` (= `moveTo` ms + 80,
  then `click`), `moveTo(sel, ms)`, `click(sel)`, `wait(ms)`, `hideCursor()`, `place(x, y, …)`, `type(sel, text, ms)`.
  Keep the timeline's shape (`window.__timeline = { started, duration, captions, pointer, camera?, sfx? }`), the
  `run()` that awaits fonts, sets `started`, awaits `play()`, `hush()`es, sets `duration` and `window.__demoDone`.
- Keep the scene anchors exactly (Replix's tests drop their own scenes in by them): the scenes are
  `<section class="scene" data-scene="N">` either inside `<div class="rx-layer" id="rx-world">`, closed by
  `  </div>\n  <div class="rx-layer" id="rx-flat">` (two spaces before each tag), or between `<div id="viewport">`
  and `<div id="ripple"></div>`. `play()` runs from `async function play() {` to the next line that is exactly `}`.
- Keep the markers `tools.compose` finds: one `:root {` block first in the `<style>`, the app's tokens first and the
  style's own after a `/* ---- The <name> look.` comment; CSS in `/* ---------------- <name> ----------------` sections,
  with the placeholder shell in sections named `app shell …` and `UI primitives …`, and the engine's own named
  `stage …`, `engine: …` and `cursor …`; the "Shared chrome" and "Playback engine" `/* … */` comment blocks around
  the chrome script, with the prelude (`$`, `$$`, `wait`, `fit()`) before "Shared chrome".
- Prefix every engine class, layer id, engine-only custom property and `@keyframes` name with a short prefix of the
  style's own (e.g. `cx-`; `rx-` is fine for the shared layers): the agent pastes the app's real CSS and `:root`
  tokens into the same page, and generic names (`.row`, `.count`, `.line`, `.mark`, `.layer`, `--bg`) collide.
- Derive the style's colours from `--brand` (`color-mix`) so every product gets its own version of the look; give
  derived accents a lightness floor (or a `--<prefix>-acc` the agent can set), since many products' `--brand` is
  near-black or near-white.
- `warn(msg)` for misuse the agent can fix (a missing scene, an empty selector, a hidden element lifted): it lands in
  the timeline's warnings as `page error: motion: …`.
- Everything the agent never needs to touch goes below a "Playback engine — do not edit below except play()" line.

## The render contract (what a skeleton can ask of the render)

| Need | How |
|---|---|
| Captions, voice | `say(text)` / `hush()` push to `window.__timeline.captions`; each holds ≥ 1.2 s + 0.45 s per word |
| Click sounds, auto zoom | `window.__timeline.pointer` move/click events with stage-px boxes |
| The page moves its own camera (3D, push-ins) | `__timeline.camera = true`: the render skips auto zoom (and `style.json` `ownCamera: true`) |
| Sound effects | `__timeline.sfx.push({ type, time })` with a type from the list above. Keep cues sparse (rate-limit them), never one per keystroke |
| The colour of the video's bars | `<meta name="replix-letterbox" content="…">`, read on every frame: set it from the stage's background, and switch it on a cut between light and dark scenes |
| Deterministic time | Automatic: timers, rAF, Date, Web Animations, CSS transitions. No `Math.random` (use a seeded PRNG), no SMIL, no `<video>`, no `animation-timeline` |

Nothing else exists: no per-style default options (voice, music, captions), no new sounds, no footage.

## Lessons (each cost a render cycle)

- **WAAPI chains:** every engine move uses `fill: 'forwards'` and starts from the value the last move left (track it
  in JS). A delayed animation with `fill: 'both'`/`'backwards'` overrides earlier ones before it starts.
- **One property, one chain:** `transform`, `translate`, `scale` and `rotate` are separate properties: use `transform`
  for a pose and the individual ones for moves and drift, so they compose instead of overriding.
- **A layer's animations outlive its beat:** a held end (`fill: 'forwards'`) is not cancelled by a later inline style.
  When a beat drops a shared layer, cancel its animations (`getAnimations().forEach(a => a.cancel())`) and reset it.
- **`offsetLeft` is relative to the nearest positioned ancestor:** give a measured container `position: relative`.
- **Fonts for elements built during playback** are not loaded by `document.fonts.ready`: `document.fonts.load(…)`
  them in `run()` before `play()` starts, or the first measurements use a fallback font.
- **`var()` does not work in SVG presentation attributes** (`stop-color="var(--x)"`): use `style="stop-color:…"`.
- **Motion paths:** sample a curve into `translate` keyframes yourself; `offset-path` coordinates are ambiguous.
- **Sampled easings:** a `curve('cubic-bezier(…)')` helper must parse after the `(`:
  `css.slice(css.indexOf('(')).match(/-?[\d.]+/g)`; matching from the start catches the hyphen in "cubic-bezier".
- **A turned window's near side is the bigger one** (`rotateY(+)` brings the left side forward): shift the pose
  toward the far side, or the near side leaves the frame. Check that click boxes are inside 1280×800.
- **The stage's edges meet the video's bars:** anything crossing them ends on a hard line in 16:9. Fade the stage
  edges into the background (an overlay gradient), or keep content inside.
- **Layer order:** set dressing belongs under the headline layer, not over it.
- **Stacking contexts:** a layer whose children carry z-indexes needs its own (`z-index: 0` on it), or its children
  rise above sibling layers (the window, the cursor) wherever it is moved.
- **Cloned UI** (hero cards, lifted pieces, rows) loses ancestor-dependent styles and keeps its size: tell the agent
  to give lifted elements their own classes, and let a swelling child overflow its card during the move.
- **Overlay on a button** (a colour morph) needs `z-index: -1` inside an `isolation: isolate` button, or it covers
  the label.
- **Zero-size helper classes:** a full-stage `overflow: hidden` container must not carry a `width: 0; height: 0`
  anchor class; `inset: 0` does not beat an explicit width, and everything inside is clipped away.
- **Inline elements ignore width and height:** particles made of `<i>` need `display: block`.
- **Blur and masks flatten 3D** containers; `filter: blur()` on big areas is slow to render: keep both short or small.
  No `backdrop-filter`.
- **Stepped effects** (glitches, flicker, RGB split, noise): step them on a fixed time grid (every 1/30 s of virtual
  time) with a seeded PRNG keyed by the step, so 30 fps and 60 fps renders show the same frames. SVG filters
  (`feTurbulence`, `feDisplacementMap`) are slow: drive them from JS and keep them small.
- **Encoding:** the mp4 is H.264 yuv420p: 1–2 px colour fringes and thin neon strokes soften, dark gradients band.
  Judge such effects on stills, not on taste.
- **Flashing:** at most 3 flashes per second, no full-frame saturated red flashes.
- **Light backgrounds and captions:** the default caption is white text with a soft shadow; over white type it turns
  to a grey smear. The SKILL.md says where captions sit (over screens, on dark) and where to `hush()`.
- **Dark stages:** set the letterbox meta to the dark colour, and keep derived accents bright enough on it.
- **Light and dark in one film:** switch the letterbox meta on the cut, with the stage's background; fade the
  stage's edges into it so no band shows.
- **The app's CSS shares the page:** the skeleton's placeholder shell (`.app`, `.topbar`, `.sidebar`, …) is replaced
  by the app's own, and the engine's rules must not depend on it: style the engine's wrappers by its own prefixed
  classes, never by the shell's.
