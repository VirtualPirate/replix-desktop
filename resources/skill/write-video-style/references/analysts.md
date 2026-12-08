# Analyst prompts

Start all missing analysts in one message (parallel `Agent` calls, `subagent_type: general-purpose`). Each gets the
shared context block, then its own task. Fill every `{…}` slot: `{ref}` is `job.ref`, `{reference}` is
`job.reference`, the numbers come from `ref/info.txt` and `ref/fps.txt`, the slice's range from `ref/outline.md`.

## Shared context (at the top of every prompt)

```
You are one of {N} analysts taking apart a reference motion-design video so we can copy its STYLE (not its content)
into a new demo-video style for Replix.

## Context
Replix is a desktop app where an AI agent writes ONE self-contained HTML page (a 1280×800 "stage", letterboxed into
a 1920×1080 frame) that plays a product demo with scripted animation. The page is recorded deterministically, frame
by frame, on a virtual clock (setTimeout, requestAnimationFrame, Date, Web Animations, CSS transitions/animations all
run on virtual time). So everything you describe must be reproducible with HTML/CSS/SVG/JS: transforms incl. 3D
perspective, opacity, `filter: blur()`, clip-path, masks, gradients, box-shadow, SVG stroke-dashoffset,
element.animate(). No footage, no After Effects. Describe motion in those terms, with numbers.
Stage px = 1080p px ÷ 1.35.

## Reference
{duration} s, {W}×{H}, {fps} fps. The video itself: {reference} (you can't play it; use the files below).
- Every frame: {ref}/frames/f_0001.jpg … (960 wide, so 1080p px = frame px × {k}; frame n is at t = (n-1)/{fps} s)
- Contact sheets: {ref}/sheets/s_01.jpg … (2 fps, 6×3 tiles; sheet k covers 9(k-1)…9k s, tile i at
  9(k-1) + (i-1)/2 s)
- Motion energy per frame: {ref}/energy.txt ("frame time energy": frame n's mean abs luma difference to frame n-1;
  peaks are cuts and fast moves, runs near 0 are holds); hard cuts: {ref}/scenes.txt (times)
- Colours: {ref}/colors.txt (once a second, the frame averaged to 16×9 blocks as hex: backgrounds and big fills)
- Sound: {ref}/audio.txt (levels every 0.1 s per band, loudness, onsets)
- The beat outline: {ref}/outline.md

## How to measure
You can Read images and text files, and nothing else: no ffmpeg, no node, no scripts (Bash runs only `ls` and `wc`).
Measure by reading consecutive frames: track an element's edge, size or opacity frame by frame and write the
values down (positions as % of the frame or px at 1080p, read off the image). Express per-frame progress as a
fraction of the total move and fit a cubic-bezier to it; note overshoot and springs. Use energy.txt for where moves
start and stop, colors.txt for exact background and fill colours; estimate the colour of type and thin strokes by
eye and say so. Ignore watermarks. The advertised product's brand, UI and photos are content, not style.

## Output
Write the whole report as Markdown to {ref}/reports/{name}.md (create nothing else). If that Write is refused, put
the whole report in your final message instead. Be exhaustive and numeric: it is the basis for a production engine.
Final message: "Saved {ref}/reports/{name}.md" and a 5-line summary, or the whole report if it couldn't be saved.
```

`{k}` maps a frame's pixels to 1080p: 1080 ÷ the frames' shorter side, where the frames are 960 wide and
960 × H ÷ W tall (2 for any 16:9 video, 1.125 for 9:16).

## Slice analyst (one per slice)

```
## Your slice: {t0}–{t1} s (f_{a}–f_{b})
{one or two sentences from the outline: what happens in this slice}. Also describe the hand-in from the previous beat
and the hand-off into the next.

## What to measure (measure, don't guess)
For each beat (a distinct moment/shot):
1. Time range (s and frames), what's on screen, layout (positions/sizes as % of the frame, text size in px at 1080p).
2. Every element's entrance, hold and exit: which properties change, start and end values, duration (frames and ms),
   easing (fitted from frame-by-frame progress, as above).
3. Staggers between words/letters/elements (ms) and how lines re-flow when something joins.
4. Colour treatment (hex, gradient stops), typography (family guess, weight, size).
5. 3D: tilt angles, perspective estimate (from the keystone of edges), camera moves over time.
6. Motion blur / depth of field: where, strength (blur px at 1080p), directional or not.
7. Stepped effects (flash frames, glitches, RGB split, slice displacement, noise, scanlines, flicker): per-frame values
   and the time grid they step on, not curves; for typing, characters per frame and caret blink.
8. Any cursor: design, size, path, speed profile, click feedback.
9. Transitions between beats (morph, push, zoom-through, whip, match cut, mask wipe, glitch cut), with timings.
Then a section "How to build it": concrete CSS + element.animate() keyframes for each effect, and the reusable
primitives you'd put in a motion library, with recommended defaults.
```

## Global analyst

```
You own the global look and the whole-video structure (other analysts take time slices in detail). The style will be
applied to ANY product, so we need the reusable grammar, not this video's content. Read every contact sheet, then
frames where you need detail.

## What to deliver
1. Beat sheet for the whole video: every beat with start/end (s and frame), one-line description, its device, and its
   transition into the next. Average/longest/shortest beat; hold time per beat (use energy.txt).
2. Narrative structure: the copywriting pattern, words per line, words per second, words visible at once; generalise
   into a template any product could fill, with each act's share of the length. Say which purpose it serves best:
   Walkthrough (a flow step by step), Launch (a promo film) or Explainer (a problem and how the product solves it).
3. Palette (hex; backgrounds and fills from colors.txt): background, accents and gradient stops, ink and greys, glows,
   borders, shadows. Which colours would follow a product's brand colour, and which stay fixed.
4. Typography: identify the family by letterforms (compare candidates; the style can only load Google Fonts, so name
   the closest Google font), weights, sizes (cap height in px at 1080p), letter-spacing, placement, how emphasis
   works (colour vs weight).
5. Surfaces: cards, windows, device frames, cursor.
6. Motion grammar: 10–20 style-guide rules with numbers: typical entrance/exit, durations and easing family, overlap
   between beats, how often anything is still, depth of field, motion blur, 3D, how continuity is kept.
7. Format: where things sit in 16:9; is the background light or dark (the video's bars take its colour); what
   changes for 9:16 and 1:1.
```

## Audio analyst

```
You own the audio. You can't listen: {ref}/audio.txt has the levels every 0.1 s (all, low <250 Hz, mid 250 Hz–4 kHz,
high >4 kHz, peak, in dBFS; -99 is silence), the integrated loudness and the onsets (level jumps of 6 dB or more,
with each band's level at that moment). Line them up with the picture: {ref}/scenes.txt (cuts), {ref}/energy.txt
(moves) and the frames.

Replix's render mixes: an optional voice-over (a TTS voice the user picks, one clip per caption), a music bed the
user picks (normalised, ducked under the voice), a click at each pointer click, and the page's sound cues. A style
can't add music, a voice or new sounds: it can only cue these existing effects (each peaks on its cue):
  swish   a word lands: 7–15 kHz noise, 0.26 s
  whoosh  a whip or a big move: pink noise swelling through the sweep, peak at 0.29 s
  pop     something small pops in: a tone gliding 1.4 → 0.6 kHz, 0.12 s
  press   a button press: four short partials and a tick
  chime   success: a bell, 1.4 s
  sparkle a magic moment: eight high tings and a falling glissando with an echo, 1.3 s
  ting    one sparkle lands: a 10.55 kHz ring
  glint   something comes into place: high ticks winding up to a snap, then pings; peak at 0.36 s
  key     half a second of typing (cue every 0.5 s while typing)
  count   half a second of a counter rolling (cue every 0.5 s while counting)
  impact  the hit a hard cut lands on: a kick into a short sub, a snare body and a noise snap
  riser   the build into a hit: rising noise and a sine gliding up for 1.9 s, ending on its cue
  boom    a change of shot: a sub whoomp swelling to its peak at 0.5 s
  puff    a shape pops into a diagram: 160 ms of band-passed noise, peak at 70 ms
  cheer   the payoff: 2.4 s of clapping
  snap    a page switches: a glassy 10 ms click and ring
  typing  half a second of light, bright typing (cue every 0.5 s while typing)
  blip    a small element appears (a line, a chip): a glass blip, gone by 80 ms
  hiss    the build into a finale: 3 s of hiss rising, cut dead on its cue
  tick    something pops in: a soft double tick, 42 ms apart

## What to deliver
1. Voice-over or vocals? (sustained mid-band energy with a 3–6 Hz modulation of the 0.1 s levels; where it starts and
   stops). If yes: how many words per second it would need, and where it is silent.
2. Music: where it starts and ends, the energy curve (level per 0.5 s), build-ups and drops, the beat if the onsets
   repeat at a steady interval (its period and BPM).
3. Every sound effect: timestamp, its band profile, which of the effects above it is closest to (or none), and its
   level relative to the music.
4. Sync: which visual events (cuts, word landings, clicks, logo hits) have a sound, and how tight the lock is (±0.1 s
   is the grid).
5. Recommendations for the style: which existing effects to cue on which kind of beat (sparse: at most one every
   ~0.5 s, never one per keystroke or per word in a fast build), or none if the reference's sound is only music.
```
