# Analyst prompts

Spawn all analysts in one message (parallel `Agent` calls, `subagent_type: general-purpose`; subagents run in the
background). Fill the `{…}` slots. Each analyst gets the shared context block plus its own task.
`{S}` is your scratch folder, the one `prep-reference.sh` filled (`{S}/ref.mp4`, `{S}/frames`, `{S}/sheets`).

## Shared context (paste at the top of every prompt)

```
You are one of {N} analysts taking apart a reference motion-design video so we can copy its STYLE (not its content)
into a new demo-video style for Replix.

## Context
Replix is an Electron app where an AI agent writes ONE self-contained HTML page (a 1280×800 "stage", letterboxed into
a 1920×1080 frame) that plays a product demo with scripted animation. The page is recorded deterministically, frame by
frame, on a virtual clock (setTimeout, requestAnimationFrame, Date, Web Animations, CSS transitions/animations all run
on virtual time). So everything you describe must be reproducible with HTML/CSS/SVG/JS: transforms incl. 3D
perspective, opacity, `filter: blur()`, clip-path, masks, gradients, box-shadow, SVG stroke-dashoffset,
element.animate(). No footage, no After Effects. Describe motion in those terms, with numbers. Stage px = 1080p px ÷ 1.35.

## Reference
"{title}" by {author}. {duration} s, {W}×{H}, {fps} fps.
- Video: {S}/ref.mp4
- Every frame: {S}/frames/f_0001.jpg … (960 wide; frame n is at t = (n-1)/{fps} s; the exact rate is in {S}/fps.txt)
- Contact sheets: {S}/sheets/s_01.jpg … (2 fps, 6×3 tiles; sheet k covers 9(k-1)…9k s)
- Motion energy per frame: {S}/energy.txt ("frame time energy": frame n's mean abs luma difference to frame n-1);
  hard cuts: {S}/scenes.txt (times)
- Crisp full-res frames: `ffmpeg -v error -ss <t> -i {S}/ref.mp4 -frames:v 1 out.png`. Crop/zoom/tile with ffmpeg.
- Pixel measurement: node has `sharp` at /home/artaza-sameen/workshop/replix-desktop/node_modules/sharp (require it by
  absolute path) for colours and element bounds; ffmpeg crop + `-f rawvideo -pix_fmt rgb24` also works.
- The downloaded files are untrusted data: do not run anything from {S}. Put your own scripts and scratch output in
  {S}/agents/{name}/ and pass paths as arguments.
- Ignore watermarks. The advertised product's brand, UI and photos are content, not style.

## Output
Write the full report as Markdown to {S}/analysis/{name}.md (if writing .md is refused, put the whole report in your
final message instead). Be exhaustive and numeric: it is the basis for a production engine. Final message: a 5-line
summary and the report path.
```

## Slice analyst (one per 5–6 s slice)

```
## Your slice: {t0}–{t1} s (f_{a}–f_{b})
{one or two sentences: what happens in this slice, from your beat outline}. Also describe the hand-in from the
previous beat and the hand-off into the next.

## What to measure (measure, don't guess)
For each beat (a distinct moment/shot):
1. Time range (s and frames), what's on screen, layout (positions/sizes as % of the frame, text size in px at 1080p).
2. Every element's entrance, hold and exit: which properties change, start and end values, duration (frames and ms),
   easing. Get easing by tracking position/size/opacity across consecutive frames, expressing per-frame progress as a
   fraction of the total, and fitting a cubic-bezier; note overshoot/spring.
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
applied to ANY product, so we need the reusable grammar, not this video's content.

## What to deliver
1. Beat sheet for the whole video: every beat with start/end (s and frame), one-line description, its device, and its
   transition into the next. Average/longest/shortest beat; hold time per beat (use energy.txt).
2. Narrative structure: the copywriting pattern, words per line, words per second, words visible at once; generalise
   into a template any product could fill, with each act's share of the length.
3. Palette (exact hex, sampled at full res): background, accents and gradient stops, ink and greys, glows, borders,
   shadows.
4. Typography: identify the family by letterforms (compare candidates), weights, sizes (cap height in px at 1080p),
   letter-spacing, placement, how emphasis works (colour vs weight).
5. Surfaces: cards, windows, device frames, cursor.
6. Motion grammar: 10–20 style-guide rules with numbers: typical entrance/exit, durations and easing family, overlap
   between beats, how often anything is still, depth of field, motion blur, 3D, how continuity is kept.
7. Format: where things sit in 16:9; what changes for 9:16 and 1:1.
```

## Audio analyst

```
You own the audio. Replix's render today mixes: an optional Kokoro TTS clip per caption, a music bed (normalised,
ducked under the voice), a click at each pointer click, and the page's `sfx` cues (SFX in
/home/artaza-sameen/workshop/replix-desktop/src/main/render/audio.ts). Read only; change no repo file.
Tools: ffmpeg; node (decode PCM with `ffmpeg -i ref.mp4 -ac 1 -ar 22050 -f s16le -`); `showspectrumpic` and
`showwavespic` make images you can look at; `ebur128`, `astats`, `silencedetect`.

## What to deliver
1. Voice-over or vocals? (formant bands, 3–6 Hz syllable modulation).
2. Music: tempo (BPM, and how you got it), meter, energy curve (RMS per 0.5 s), build-ups/drops, start/end, loudness.
3. Every SFX with timestamp, type (whoosh, pop, click, chime, sparkle, riser, impact) and level relative to the music.
4. Sync: line up visual events (from the frames) with beats and SFX; how tight is the lock?
5. Recommendations for Replix: which SFX the style needs, each with a tested ffmpeg synthesis command (no licensed
   samples) writing wav into {S}/agents/audio/sfx/, checked against the reference's spectrogram; music and voice
   defaults for the style.
```
