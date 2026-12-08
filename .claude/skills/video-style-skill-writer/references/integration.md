# Building and wiring a style

## The render contract (what a skeleton can ask of the render)

Prefer what exists; extend the contract only when the style cannot work without it, and then document it in
`ARCHITECTURE.md` › The timeline. Existing features:

| Need | How |
|---|---|
| Captions, voice | `say(text)` / `hush()` push to `window.__timeline.captions`; hold ≥ 1.2 s + 0.45 s per word |
| Click sounds, auto zoom | `window.__timeline.pointer` move/click events with stage-px boxes |
| The page moves its own camera (3D, push-ins) | `__timeline.camera = true`: the render skips auto zoom. The Tools panel's note is not automatic: `VideoTab` in `tools-panel.tsx` checks `style === "launch"` (Auto zoom and Format notes); add the new id there, and e2e asserts the note's text |
| Sound effects | `__timeline.sfx.push({ type, time })` with a type from `SFX` in `src/main/render/audio.ts` (swish, whoosh, pop, press, chime, sparkle, ting). A new sound: an ffmpeg synth entry in `SFX`, its name in the `Sfx` type (`src/shared/types.ts`) and in the skeleton's `SOUNDS` list; match the reference's character and level (the audio analyst's recipe). Changing a synth's args: bump `-v1` in `synthWav`'s cache name, or the old wav in `~/.cache/replix/sfx/` keeps playing. Each cue is an ffmpeg input branch: keep cues sparse (rate-limit like launch's `cue()`), never one per keystroke |
| Light background in the video's bars | `<meta name="replix-letterbox" content="…">` (the launch skeleton sets it from the stage's computed background) |
| Deterministic time | Automatic (`resources/render/clock.js`): timers, rAF, Date, Web Animations, CSS transitions. No `Math.random` (use a seeded PRNG), no SMIL, no `<video>`, no `animation-timeline` |

## Engine rules

- One call per beat, each awaiting its own duration; holds are `wait(ms)`. Document every call's cost in ms in the
  SKILL.md API table, computed from the code.
- Keep the shared API names the fake agents use: `scene(n)`, `say`, `hush`, `tap`, `moveTo`, `click`, `wait`,
  `hideCursor`, `place`, `type`. Keep the timeline shape and `window.__demoDone`.
- Keep the fake-agent anchors exactly, or add new ones to `demo()` in `e2e/fake-claude.mjs`: scenes are
  `<section class="scene" data-scene="N">` between `<div id="viewport">` and `<div id="ripple"></div>` (polished), or
  between `<div class="rx-layer" id="rx-world">` and `  </div>\n  <div class="rx-layer" id="rx-flat">` (launch; the
  fake detects it by `id="rx-world"`). `play()` runs from `async function play() {` to the next line that is exactly
  `}`. The fake calls `scene(n)`, `say(text)`, `tap(sel, ms)` (it budgets `moveTo` ms + 80 and `click` 350),
  `wait(ms)`, `hideCursor()` and `place(x, y, 0)`: keep those signatures.
- Keep the markers `scripts/compose-test-page.py` needs: a first `:root {` block, a CSS comment to insert the app's CSS
  before, the "Shared chrome" and "Playback engine" `/* … */` comment blocks around the chrome script, and the
  `play()` shape above. Images a test needs go in the test page's `assets/` folder by hand.
- Prefix every engine class, layer id, engine-only custom property and `@keyframes` name (the launch engine prefixes
  classes and ids with `rx-`): the agent pastes the app's real CSS and `:root` tokens into the same page, and generic
  names (`.row`, `.count`, `.line`, `.mark`, `.layer`, `--bg`) collide.
- Derive the style's colours from `--brand` (`color-mix`) so every product gets its own version of the look.
- Everything the agent never needs to touch goes below a "do not edit below except play()" line.

## Wiring a style

| File | Change |
|---|---|
| `src/shared/types.ts` | Add the id to `Style` |
| `src/shared/options.ts` | Add `{ id, label, short, description }` to `STYLES`, and the style's `DEFAULT_FRAME` entry (a `Record<Style, Frame>`: typecheck fails without it): `none` for a style in `OWN_CAMERA` (only walkthrough and polished draw frames) |
| `src/main/paths.ts` | Add the folder to `SKILLS` |
| `src/renderer/src/components/workspace/style-picker.tsx` | Add the style's poster still `src/renderer/src/assets/style-thumbnails/<id>.svg` (160×100 viewBox, self-contained) and its `THUMBS` entry |
| `src/renderer/src/components/workspace/tools-panel.tsx` | A style whose page moves its own camera: add it to `OWN_CAMERA` (the Auto zoom and bars notes; it also hides the Frame section and the preview's sample still); e2e asserts the note's text. A style left out of it gets the Frame section, so its skill must draw the four frames as walkthrough and polished do (`assets/frames/`, the FRAME markers, `data-frame`, a Frame section in SKILL.md) |
| Every other style's `SKILL.md` | Nothing. A skill never knows about other skills: it names no other style or skill folder, not even in its "another style" reply ("…start a new demo and pick that style."). Never edit another style's skill to add a new one |
| `e2e/full-flow.mjs` | Style phase: card count, a run of the new skill (prompt, `r.skill`, `job.style`), the version tag, any Tools change; add its demo id to the cleanup loop |
| Per-style default options | Only the frame (`DEFAULT_FRAME`, above); the rest of `DEFAULT_OPTIONS` (`src/shared/options.ts`) is global, so a new demo of any style starts with Ava, Advertising marketing and Minimal (white) captions. A style that needs other defaults is a product change: ask the user first |
| A new music track | The file in `resources/music/`, an entry in `TRACKS` in `src/shared/options.ts` and in `src/main/render/audio.ts` (with its measured `lufs`); licence it |
| `e2e/fake-claude.mjs` | Only if the skeleton has new anchors (see Engine rules) |
| `ARCHITECTURE.md`, `CLAUDE.md` | Styles, skill map, `job.json` style values, timeline fields, skills list |
| `package.json` | Nothing: `build.extraResources` ships `skill/**`, every skill folder |

## Testing on real screens

Existing versions hold real transcribed screens: `~/.config/Replix/projects/*/demos/*/v*/index.html`
(`grep -o '<title>[^<]*'` to choose). `scripts/compose-test-page.py` splices their CSS, chrome script and scenes into
your skeleton by line ranges (find them with `grep -n`), with a `play()` you write that uses every call. Render options:
copy any version's `options.json` and set `fps: 30`, `voice: "off"`, `captions: false` for fast visual passes; turn
voice and captions on once, to check them.

## Lessons (each cost a render cycle)

- **WAAPI chains:** every engine move uses `fill: 'forwards'` and starts from the value the last move left (track it
  in JS). A delayed animation with `fill: 'both'`/`'backwards'` overrides earlier ones before it starts.
- **One property, one chain:** `transform`, `translate`, `scale` and `rotate` are separate properties: use `transform`
  for a pose and the individual ones for moves and drift, so they compose instead of overriding.
- **`offsetLeft` is relative to the nearest positioned ancestor:** give a measured container `position: relative`.
- **Fonts for elements built during playback** are not loaded by `document.fonts.ready`: `document.fonts.load(…)`
  them before `play()` starts, or the first measurements use a fallback font.
- **`var()` does not work in SVG presentation attributes** (`stop-color="var(--x)"`): use `style="stop-color:…"`.
- **Motion paths:** sample a curve into `translate` keyframes yourself; `offset-path` coordinates are ambiguous.
- **A turned window's near side is the bigger one** (`rotateY(+)` brings the left side forward): shift the pose
  toward the far side, or the near side leaves the frame. Check that click boxes are inside 1280×800.
- **The stage's edges meet the video's bars:** anything crossing them ends on a hard line in 16:9. Fade the stage
  edges into the background (an overlay gradient), or keep content inside.
- **Layer order:** a 3D set dressing (tunnel walls) belongs under the headline layer, not over it.
- **Cloned UI** (hero cards, rows, scatter) loses ancestor-dependent styles and keeps its size: clip with care, and
  let a swelling child overflow its card (`overflow: visible` on the card during the move).
- **Overlay on a button** (a colour morph) needs `z-index: -1` inside an `isolation: isolate` button, or it covers
  the label.
- **Blur and masks flatten 3D** containers; `filter: blur()` on big areas is slow to render: keep both short or
  small.
- **Light backgrounds and captions:** the default caption preset is white text; check readability in a render with
  captions on. Captions are the voice-over and hold ≥ 1.2 s + 0.45 s per word: fast on-screen type is never captions.
- **Dark stages:** set `replix-letterbox` (the Format note in the Tools panel says "black bars" for other styles), and
  give derived neon/accent tokens a lightness floor: many products' `--brand` is near-black.
- **Stepped effects** (glitches, flicker, RGB split, noise): step them on a fixed time grid (e.g. every 1/30 s of
  virtual time) with a seeded PRNG keyed by the step, so 30 fps and 60 fps renders show the same frames. Drive SVG
  filters (`feTurbulence`, `feDisplacementMap`) from JS, keep them small: they are slow to render.
- **Encoding:** the mp4 is H.264 yuv420p (crf 18): 1–2 px colour fringes and thin neon strokes soften, dark gradients
  band. Judge such effects on full-resolution frames of the encoded video, not on page stills.
- **Flashing:** at most 3 flashes per second, no full-frame saturated red flashes (WCAG 2.3.1).
- **Stacking contexts:** a layer whose children carry z-indexes (slats, bands) needs its own stacking context
  (`z-index: 0` on it), or its children rise above sibling layers (the window, the cursor) wherever it is moved.
- **Test pages keep the skeleton's placeholder shell CSS** next to the app's: a generic rule like `.app { flex-direction:
  column }` silently re-lays out the real shell. Strip the skeleton's shell block from the composed test page.
- **A fourth style is not a thread card:** the thread suggests three styles; tests and `real-run.mjs` pick any other
  style through Browse (Choose a style). Each new style also bumps every "Browse all N styles" string and the style
  count in `e2e/full-flow.mjs`.
- **Dark and light in one film:** `replix-letterbox` is read once, so a white interlude in a dark style keeps black
  bars: fade the white stage's edges into the bar colour, and tell the agent to `hush()` captions there (the default
  caption is white text).
- **Sampled easings:** a `curve('cubic-bezier(…)')` helper that matches numbers with `/[-\d.]+/` also matches the
  hyphen in "cubic-bezier" and returns 0 until the end (the spotlight skeleton has this bug). Parse after the `(`:
  `css.slice(css.indexOf('(')).match(/-?[\d.]+/g)`. Every loop-driven move froze, then jumped, until this was fixed.
- **A layer's animations outlive its beat:** `go()` holds its end (`fill: 'forwards'`), and a later inline style or
  `setNow()` does not cancel it, so a fade-out of the story layer kept every later diagram invisible. When a beat drops
  a shared layer, cancel that layer's animations (`getAnimations().forEach(a => a.cancel())`) and reset its style.
- **Zero-size helper classes:** a full-stage `overflow: hidden` container must not carry a `width: 0; height: 0`
  anchor class; `inset: 0` does not beat an explicit width, and everything inside is clipped away.
- **Inline elements ignore width and height:** particles made of `<i>` need `display: block` when shown.
- **A light style with white interludes:** one letterbox colour for haze and white scenes; pick a pale one (the haze
  at ~7 %) and fade a wider stage edge (~9 %) into it, or the bars read as blue bands on the white scenes.
- **Content the screens don't show** (terminal commands, code, logs): the generated SKILL.md must say where it comes
  from (the README, `package.json` `bin` and `scripts`, the docs) and what to do for a product without it, or the
  agent invents it.
