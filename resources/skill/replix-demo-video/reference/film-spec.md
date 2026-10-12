# film.json: the render spec

The render engine plays `film.json` with `player/player.html` (same effects as the Replix in-app
preview), captures every frame at 30 fps and encodes an H.264 mp4 with narration, music and click
sounds. Everything below is exactly what the player does; nothing else is read.

## Shape

```jsonc
{
  "format": "16:9",                       // 16:9 → 1920×1080 · 9:16 → 1080×1920 · 1:1 → 1080×1080
  "product": { "name": "Taskly" },
  "views": {                              // view id → HTML file (absolute, or relative to film.json)
    "dashboard": "/abs/…/analysis/views/dashboard.html",
    "task-open": "views/task-open.html"
  },
  "scenes": [ { /* see Scenes */ } ],
  "captions": { "captions": true, "captionFont": "sans", … },   // see Captions
  "brand": { "mode": "default", "name": "Taskly", "logo": null }, // none | default | upload
  "audio": { "voice": "ava", "speed": 1, "voiceover": null, "music": "soft-focus",
             "musicVolume": 30, "narrationVolume": 80, "duck": true, "sfx": "auto" }
}
```

## Scenes

```jsonc
{
  "id": "a1b2", "title": "Assign and schedule",
  "duration": 12,                // seconds on screen (the scene's length never changes with speed)
  "narration": "Give each task an owner…",   // spoken (TTS) and shown as the caption
  "view": "dashboard",           // view shown when the scene starts
  "fx": {
    "zoom": "gentle",            // off | gentle (1.15×) | strong (1.4×)
    "target": "assignee",        // data-target in `view`: what the camera, cursor and highlight aim at
    "cursor": true,              // show the cursor
    "click": "ring",             // none | ripple | ring
    "highlight": false,          // dim everything except the clicked element
    "callout": true, "calloutText": "Assign in one click",
    "calloutPos": "auto",        // auto (above the target) | top | bottom (over the frame)
    "transition": "cut",         // how this scene LEAVES: cut | fade | slide | zoom
    "speed": 1                   // plays the action faster (1.5 = the action ends at 2/3 of the scene)
  },
  "steps": [ … ]                 // optional, see Steps
}
```

**Action progress `p`** (0→1) is the clock every effect uses: `p = seconds_into_scene × speed / duration`,
clamped to 1. With `speed > 1` the action finishes early and the last state holds.

### A scene without `steps` (exactly the preview)

| p | what happens |
|---|---|
| 0 → 0.35 | cursor glides (ease in-out) from below-right of the target to its centre |
| 0 → 0.4 | zoom eases in, centred on `fx.target` |
| 0.4 | click: `ripple` expands for 0.12 of p · `ring` pulses until the scene ends · click sound |
| 0.4 + | `highlight` fades in over 0.2 s and stays until 0.2 s before the scene ends |
| 0.45 → 0.53 | callout fades in, stays to the end |
| 0.85 → 1 | zoom eases back out |
| last scene, 0.55 → 0.65 | end card (brand) fades in over a dark scrim |

No visible cursor (`cursor: false`) means no click effect and no click sound; zoom, highlight and
callout still work.

### Steps (granular actions)

`at` is p (0–1, after speed). Steps run in `at` order; equal `at` keeps array order.

| step | meaning |
|---|---|
| `{ "at": 0.1, "do": "move", "target": "new-task" }` | cursor starts gliding to the target at `at`; arrives 0.9 s (action time) later, or at the next step if that is sooner |
| `{ "at": 0.35, "do": "click", "target": "new-task" }` | click at exactly `at` (glides there first if needed, starting ≤ 0.9 s earlier); ripple/ring + click sound + highlight (if `fx.highlight`) |
| `{ "at": 0.4, "do": "view", "view": "task-open" }` | swap to another view (the state after the click), 0.15 s crossfade |
| `{ "at": 0.55, "do": "type", "target": "task-title", "text": "Write launch FAQ" }` | types 14 chars/s (faster if the next step comes first) with a caret; `<input>`/`<textarea>` get their value, any other element has its last text replaced |
| `{ "at": 0.8, "do": "scroll", "y": 320 }` | scrolls the view's page (or `"target"`'s scroll container) to `y` px over 0.8 s |

- **Targets must exist in the view that is active at that moment** (after earlier `view` steps). A
  missing target is skipped and reported as a `warning:` line by `frames`/`film`.
- The camera (zoom origin, and the crop in 9:16 / 1:1) starts on `fx.target` and follows each
  move/click target, and the typed text of a `type` step, gliding with the cursor.
- Highlights, rings and carets end when the next move/click/view step starts.
- The cursor stays where it was after a `view` swap (it does not jump).
- Leave ≥ 0.05 between steps; a scene's last step should be ≤ 0.85 so it is seen before the
  transition. Steps replace the default glide/click at 0.4 (zoom and callout timing are unchanged).

## Transitions (0.4 s at the start of the next scene)

`fade`: the old scene fades out over the new · `slide`: new pushes in from the right · `zoom`: new
fades in while scaling 1.1 → 1 · `cut`: none. The last scene's transition is unused.

## Framing per format

The 1280×720 view always covers the frame. 16:9 shows it whole; 9:16 and 1:1 crop it around the
camera focus, so in vertical videos aim scenes at targets (with `steps`, the camera follows them).
Overlays keep the preview's proportions: chrome scales with the frame's short side / 540 (the same size in 16:9, 9:16 and 1:1 at 1080).

## Captions

`captions` uses the app's caption settings: `captions` (false = off), `captionFont`
(sans = Inter · serif = DM Serif Display · mono = JetBrains Mono · rounded = Nunito · condensed =
Oswald), `captionWeight` 400–800, `captionCase` normal|upper, `captionFill` none|solid|glass|highlight|outline,
`captionFillColor`, `captionFillOpacity` 0–100, `captionSize` (px when the frame's short side is 540 px),
`captionPosition` top|middle|bottom, `captionX`/`captionY` nudge in % of the frame, `captionColor`.
Each scene's `narration` is its caption, for the whole scene. `subtitles`: path to an .srt/.vtt
whose cues replace the narration text (timed by the file).

## Brand

`none` · `default`: product-name pill top-right + end card on the last scene · `upload`: `logo`
(absolute image path or data: URL) in the same places. The pill covers the top-right corner of the
frame, so avoid targets there when brand is on.

## Audio

| field | meaning |
|---|---|
| `voice` | `ava` (US female), `maya` (UK female), `leo` (US male), `sam` (US male, deeper); `null`/`"none"` = no narration |
| `speed` | 0.8 / 1 / 1.2 speaking rate |
| `voiceover` | absolute path to a recorded voiceover; with `voice: null` it is the whole narration track from 0 s |
| `music` | `soft-focus` · `calm-drive` · `bright-start` · `pulse` · absolute path to a track · `null` |
| `musicVolume`, `narrationVolume` | 0–100 (defaults 30 / 80 = the reference levels) |
| `duck` | music dips under narration |
| `sfx` | `auto`: a soft click at every click of a visible cursor · `off` |

Narration starts 0.3 s into its scene. A clip longer than the scene is sped up (≤ 1.35×), then
trimmed with a fade, so keep narration to ~2.5 words per second of scene. Music loops if short,
fades in 1.5 s / out 2.5 s, sits at −18 LUFS (−22 under narration). TTS runs locally (Kokoro); the
first render downloads the voice model (~90 MB) once.

## Verify cheaply, then render

The render command is in job.json `tools.render` (`<render>` below).

```bash
<render> frames film.json /tmp/frames 1,3.5,6,12.2 [--format 9:16]   # PNGs + warnings, ~2 s
<render> film film.json --out out/video.mp4 --thumb out/thumb.jpg --progress progress.jsonl
<render> snapshot views/x.html views/x.png views/x.targets.json        # PNG @2x + [data-target] boxes
```

`frames` prints `{"duration","frames":[…],"warnings":[…]}`; read a few PNGs: mid-glide, just after
the click (p ≈ 0.45), after each view swap and typed text, and the last scene. Fix every warning
before `film`. `film` prints `{"video","thumb","duration"}` as its last stdout line (exit 0), or
`replix-render: error: …` on stderr (exit 1). It takes roughly 1–2 s per second of video.

## Pitfalls

- A `fx.target` or step target that isn't a `data-target` in the active view → the camera and cursor
  aim at the centre. Check `warnings`.
- Views must not need scripts or the network: scripts in views don't run, http(s) is blocked, CSS
  animations jump to their end state and transitions are off (frames must not depend on time).
- System font stacks (`-apple-system`, `BlinkMacSystemFont`, `SF Pro`, `Segoe UI`, `Helvetica
  Neue`, `Roboto`, `Inter`) render as the bundled Inter, and `SF Mono`/`Menlo`/`Monaco`/`Consolas`/
  `JetBrains Mono` as JetBrains Mono, on every machine. Other fonts must be embedded as data: URIs.
- `calloutPos: "auto"` sits above the target (below it when there's no room). Bottom callouts are
  lifted above bottom captions.
- 9:16 frames are narrow: captions wrap to more lines, so keep narration short for vertical videos.
- Type into a real `<input placeholder="…">` so the placeholder disappears as typing starts.
