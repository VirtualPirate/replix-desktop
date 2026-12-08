---
name: write-video-style
description: "Replix Desktop's style writer. Invoked with the path of a style job's `job.json`: turns the user's reference video into a new demo-style skill (create-custom-demo-video: SKILL.md, a skeleton with its own playback engine, a progress script), its style.json, and a test film of the style on the user's own screens. Runs unattended."
user-invocable: true
---

You turn a video the user likes into a **demo style** for Replix: a skill that a demo agent (Claude Code or Codex)
later runs to make product videos that move like the reference. A style is three files: a `SKILL.md` that tells the
agent what to do, an `assets/skeleton.html` whose playback engine holds every motion, and `scripts/progress.mjs`.
The agent that runs the style never sees the reference: everything it needs must be in the engine and the SKILL.md.

**Core principle: measure, don't guess.** Every duration, easing, size and colour in the engine comes from frames of
the reference, not from taste. Analysts work from the extracted frames and measurements; you check the result by
rendering it on real screens and reading its stills next to the reference's frames.

Nobody answers questions: the run is headless. Never ask, never wait for confirmation; decide and go on.

## The job

You get the path of a `job.json` (after `/write-video-style`): read it first.

| Field | Meaning |
|---|---|
| `id`, `pass` | The style's id and this pass's number (1 for the first). |
| `name`, `short` | The style's name ("Split-screen editorial launch") and its short name ("Editorial"), as the user typed them. |
| `description` | What it looks like, in the user's words, or `""` (then you write one in `style.json`). |
| `prompt` | `""` for pass 1. On a later pass: what the user wants changed ("Headlines build slower than the reference"). |
| `reference` | The user's video file. Read-only. |
| `ref` | The prep folder: frames, sheets, measurements, and `reports/`. Kept across passes and retries. |
| `out` | This pass's folder. Write everything you make here (see [Outputs](#outputs)). |
| `previous` | The last finished pass's folder (its `skill/`, `style.json`, `proof/`, `play.js`). Absent for pass 1. Read-only. |
| `tryOn` | `{ html, title }`: a version of one of the user's demos (`html` is its `index.html`, next to its `assets/`). Its real screens are what the test film shows. Read-only. |
| `templates` | The built-in style skills' folders. Read them to build from; never edit them. |
| `progress` | The progress file. Write to it only through `tools.progress`. |
| `tools` | Shell commands. Run each exactly as given and append your arguments (below). |

**Tools.** Read, Glob and Grep work anywhere. Write and Edit work only inside your working folder (the style's
folder, which holds `ref` and `out`); Write creates folders. Bash runs only `ls`, `wc` and the `tools` commands:
everything else is refused (`cp`, `mkdir`, `cat`, `node -e`, `ffmpeg`, `python`, …). To copy a text file, Read it and
Write it. The Agent tool starts the analysts.

| Tool | Append | Does |
|---|---|---|
| `tools.progress` | `"<label>"` or `"<label>" "<detail>"` (quote each) | Adds a step, or updates the detail of the current one (see [Progress](#report-progress)) |
| `tools.prep` | nothing | Cuts `reference` into `ref` (see [Prep](#1-prep)). Skips what is already there |
| `tools.compose` | `<skeleton.html> <page.html> <play.js>` | Builds the test film into `<out>/proof/` (see [Prove](#5-prove)) |
| `tools.timeline` | `<page.html>` | Plays a page; prints its timeline (captions, pointer, camera, sfx, duration) and `warnings` |
| `tools.frames` | `<page.html> <stillsDir> <t1,t2,…>` | PNG stills of a page at those times (seconds, comma-separated, no spaces, at most 30), composed like the video (16:9, captions on). Use `<out>/stills` |
| `tools.video` | — | Not needed: Replix renders the test film itself when you finish |

## Outputs

Replix checks these when you finish; a missing one fails the whole pass.

```
<out>/skill/create-custom-demo-video/SKILL.md               the generated skill (references/style-skill.md)
<out>/skill/create-custom-demo-video/assets/skeleton.html
<out>/skill/create-custom-demo-video/scripts/progress.mjs   a verbatim copy of a template's scripts/progress.mjs
<out>/style.json                                            see below
<out>/proof/index.html (+ assets/)                          the test film, made by tools.compose
```

Also keep `<out>/design.md` (your engine plan) and `<out>/play.js` (the test film's `play()`): a later pass starts
from them. Nothing else of yours goes anywhere.

`style.json`, exactly these five fields:

```json
{ "description": "Bold black type builds word by word over the real screens, tilted in 3D on white.",
  "purpose": "Launch", "bestFor": "Feature launches", "length": "35–45 s", "ownCamera": true }
```

- `description`: one sentence, at most 160 characters, what a video in this style looks like (the user's words if
  `job.description` has them). It names no other style, product or video.
- `purpose`: exactly `Walkthrough` (it follows a flow step by step), `Launch` (a promo film of the product) or
  `Explainer` (it explains a problem and how the product solves it).
- `bestFor`: at most 40 characters ("Feature launches", "Onboarding flows").
- `length`: the Auto length range the generated SKILL.md gives, as `"A–B s"` with an en dash.
- `ownCamera`: `true` if the skeleton sets `__timeline.camera = true` (the page moves its own camera, so no auto zoom).

## Report progress

The user watches four steps, in this order. Use exactly these labels, no others:

1. `"Cutting the video into frames"`: right after reading `job.json`.
2. `"Reading the video" "k of n"`: when the analysts start (`k` = reports already in `ref/reports/`, `n` = all
   analysts), then again with the same label and a new count each time an analyst's report is saved. Same label =
   the same step: only its detail changes.
3. `"Building the engine"`: when you start the design.
4. `"Trying it on your screens"`: when you start the test film.

## Passes, retries and resume

- **Pass 1** (`prompt` is `""`, no `previous`): all five phases.
- **A retry** runs the same pass again after a failure or a Stop: Replix empties `out` but keeps `ref`. Prep and
  Analyse resume: `tools.prep` skips what exists, `ref/outline.md` is reused, and only analysts whose
  `ref/reports/<name>.md` is missing run again. Design, Build and Prove start over.
- **A refine pass** (`prompt` set, `previous` set): see [Refine](#refine-a-later-pass). It changes only what the
  prompt asks.

## The process (pass 1)

| Phase | Do | Gate before moving on |
|---|---|---|
| 1 Prep | `tools.prep`, then read every contact sheet and write the beat outline | You can name every beat and its time range |
| 2 Analyse | One analyst per 5–6 s slice, one global, one audio, all in parallel | Every report is saved in `ref/reports/` |
| 3 Design | Reports → an engine plan in `<out>/design.md` | Every beat maps to an engine call or is dropped on purpose |
| 4 Build | The skill folder: skeleton, SKILL.md, progress.mjs | The bare skeleton plays with no warnings |
| 5 Prove | A test film on the try-on version's screens; stills next to the reference; fix | Every beat reads like the reference, or 3 fix rounds are spent |

### 1 Prep

Report `"Cutting the video into frames"`. Run `<tools.prep>`. It prints one line (name, duration, size, fps, audio,
frame and sheet counts). If it fails, stop: write nothing else. It fills `ref`:

| File | What |
|---|---|
| `info.txt` | name \| duration \| size \| fps \| audio \| frames \| sheets |
| `fps.txt` | the rate the frames were cut at (the video's, at most 60) |
| `frames/f_NNNN.jpg` | every frame, 960 wide; frame n is at t = (n-1)/fps s |
| `sheets/s_NN.jpg` | contact sheets, 2 fps, 6×3 tiles 480 wide: sheet k covers 9(k-1)…9k s, tile i (from 1, rows left to right) is at 9(k-1) + (i-1)/2 s |
| `scenes.txt` | hard cuts (seconds), one per line; empty for continuous motion graphics |
| `energy.txt` | `frame time energy`: frame n's mean abs luma difference to frame n-1 (0–255). Peaks are cuts and fast moves; long runs near 0 are holds |
| `colors.txt` | once a second, the frame averaged to 16×9 blocks of hex colour: backgrounds and large fills (thin type averages away) |
| `audio.txt` | levels every 0.1 s (all, low, mid, high band, peak, in dBFS), integrated loudness, and onsets, or `no audio track` |

If `ref/outline.md` exists, read it and go on to Analyse. Else read `info.txt`, `scenes.txt` and **every** sheet
yourself, skim `energy.txt`, and write `ref/outline.md`:

1. **Beats**: a table of every beat: start–end (s), what is on screen, the device (kinetic type, a screen in 3D, a
   wipe, a logo sting, …). Use `scenes.txt` and the energy peaks for the boundaries.
2. **Slices**: cut the video into slices of 5–6 s at beat boundaries (a shorter video is one or two slices), each
   overlapping the next by 0.2 s. Name them `slice-01`, `slice-02`, …, each with its time range and its frame range
   (`f_a`–`f_b`, a = round(t0 × fps) + 1). Then `global` and `audio`. `n` is the number of slices + 2.

The outline is kept across passes, so the slice names never change.

### 2 Analyse

Report `"Reading the video" "<k> of <n>"`, with `k` the reports already in `ref/reports/`. If `audio.txt` says
`no audio track`, write `ref/reports/audio.md` yourself ("No audio track: the style cues no sounds of its own.") and
count it as done.

Start every missing analyst in **one message** (parallel Agent calls, `subagent_type: general-purpose`), one per
slice plus `global` and `audio`, with the prompts in `references/analysts.md` (next to this SKILL.md), each slot
filled. Each writes `ref/reports/<name>.md`. When one returns: if its report file is missing (its Write was refused),
write its final message to that file yourself; then report `"Reading the video" "<k> of <n>"` with the new count. An
analyst that returns nothing usable runs once more; if it fails again, write what you measured of that slice
yourself from its frames and go on.

While they run, read in full `references/style-skill.md` and, from `templates`, the SKILL.md and
`assets/skeleton.html` of the built-in style closest to the reference (by its look: light promo type and 3D screens,
a dark promo reel, a window on a backdrop, one piece at a time on an empty canvas, an illustrated explainer, a
plain walkthrough). Skim the others' engine API tables for calls worth reusing.

### 3 Design

Report `"Building the engine"`. Read every report, then write `<out>/design.md`:

- **The beats the style is made of**: the reference's beats generalised (any product can fill them), each → one
  engine call with its fixed timings, easings and sizes, taken from the reports' measurements (cite them).
- **The film template**: the acts, each act's share of the length, the copy pattern (words per line, emphasis), the
  Auto length range.
- **The look**: colour and type tokens derived from `--brand` with `color-mix` so every product gets its own
  version; fonts (Google Fonts only).
- **What the agent writes** (screens, copy, the order of calls, captions) and **what the engine owns** (all motion).
- **Render contract**: `camera`, which sounds from the existing list and where, the letterbox colour
  (`references/style-skill.md` › The render contract).
- **Dropped**: each beat or effect you leave out, and why (it needs footage, it can't be deterministic, …).

Gate: every beat in `ref/outline.md` maps to a call or is in Dropped.

### 4 Build

Write `<out>/skill/create-custom-demo-video/`, following every rule in `references/style-skill.md`:

1. `scripts/progress.mjs`: Read a template's `scripts/progress.mjs` and Write it unchanged.
2. `assets/skeleton.html`: start from the closest template's skeleton (Read it, Write the new one). Keep its
   structure, markers, prelude, chrome, pointer and `run()`; replace the look and the engine with the design's; write
   one example scene or two and a `play()` that uses every call.
3. `SKILL.md`: modelled section by section on the closest template's SKILL.md (the list in
   `references/style-skill.md` › The generated SKILL.md), with the API table's times computed from your code.

Gate: `<tools.timeline> <out>/skill/create-custom-demo-video/assets/skeleton.html` prints an empty `warnings` array
(the engine's own `warn()` lands there as `page error: motion: …`). Fix and re-run until it does.

### 5 Prove

Report `"Trying it on your screens"`.

1. **Read `tryOn.html`**: its screens (`<section class="scene" data-scene="N">`), what each shows, the ids on their
   elements, the product's name and copy.
2. **Write `<out>/play.js`**: one `async function play() { … }` (its last line exactly `}`) that makes a film from
   those screens the way the generated SKILL.md tells the agent to: its film template, every engine call at least
   once, captions with `say()`/`hush()`, about the middle of the style's Auto length. Headlines use the product's
   real words from the page.
3. **Compose**: `<tools.compose> <out>/skill/create-custom-demo-video/assets/skeleton.html <tryOn.html> <out>/play.js`.
   It writes `<out>/proof/index.html`: your skeleton with the page's tokens (a second `:root` block), its app CSS
   (every `/* ---------------- <name>` section of its `<style>` but the old style's stage, engine, cursor and the like,
   in place of your skeleton's placeholder "app shell" and "UI primitives" sections), its chrome script (from its
   "Shared chrome" comment block to its "Playback engine" one, in place of yours), its screens (in place of your
   example scenes), its Google Fonts links and your `play()`; and copies the page's `assets/` to `<out>/proof/assets/`.
   It prints the screens and CSS sections it took and any warning. If the engine needs what the page's chrome lacks
   (a `PRODUCT` field, an `ICONS` name), Edit `proof/index.html`; and if a real agent would hit the same gap, fix the
   skeleton or its SKILL.md too. If compose fails (the page lacks a marker), make `proof/index.html` by hand the
   same way: Read both files and Write it.
4. **Timeline**: `<tools.timeline> <out>/proof/index.html`: no warnings, the duration in the style's range, every
   click box non-zero and inside the 1280×800 stage.
5. **Stills next to the reference**: `<tools.frames> <out>/proof/index.html <out>/stills <times>`, one still at the
   peak of each beat (12–20). Read each still, and the reference frame of the same beat (`ref/frames/f_NNNN.jpg`),
   side by side. Stills can't show motion: for a move whose feel matters, take 6–10 stills across it (every 1/30 s)
   and read them against the same number of consecutive reference frames.
6. **Fix**: for each beat, write down what differs (size, position, timing, colour, easing, blur, what is missing),
   fix the skeleton (and SKILL.md if a call changed), re-compose (it overwrites `proof/index.html`: hand edits there
   must be redone or moved into the skeleton) and repeat 4–5. **At most 3 fix rounds**; then keep the best state and
   note what is still off in `design.md`.

Gate: every beat reads like the reference; no clipped text, hard edges at the stage's border, off-stage clicks or
the app's CSS colliding with the engine's.

Then write `<out>/style.json`, run `ls` on `<out>/skill/create-custom-demo-video/` and its `assets/` and `scripts/`
to check the three files are there, and finish with one line: what the style looks like and the test film's length.

## Refine (a later pass)

`previous` holds the last finished pass; `prompt` says what to change. Change only that.

1. Report `"Cutting the video into frames"` and run `<tools.prep>` (it finds everything done). Report
   `"Reading the video" "<n> of <n>"`. Read `ref/outline.md` and only the reports the prompt concerns (the slices of
   the beats it names; `global` for the look; `audio` for sound).
2. Replix has already copied the last pass's `skill/` and `proof/` into `out`: edit those copies. Copy the rest of
   the last pass into `out` with Read and Write, unchanged: `style.json`, `design.md` and `play.js` (what `previous`
   lacks you make as in pass 1).
3. Report `"Building the engine"`. Make the smallest change that does what the prompt asks. If it compares with the
   reference ("slower than the reference", "the cut is softer in the video"), measure the reference's frames for
   that beat and match them. Keep the API table's times in step with the code. Note the change in `design.md`.
4. Report `"Trying it on your screens"`. Compose again (with `play.js`, changed only if the change needs it), run the
   timeline, and read stills of the changed beats next to the reference. At most 3 fix rounds.
5. Update in `style.json` only what the change affects (often `length`). Check the outputs as in pass 1.

If the prompt asks for something a style can't do (a new sound, a music track, a voice, footage), do the nearest
thing the rules allow and say so in `design.md`.

## Common mistakes

| Mistake | Fix |
|---|---|
| Writing motion from memory of the video | Every number comes from an analyst's measurement or your own frame comparison |
| One analyst given the whole video | One slice each, plus one global and one audio: depth per beat is the point |
| A beautiful engine the agent can't drive | One call per beat, documented with its cost in ms; `play()` reads as a list of beats |
| Testing on placeholder screens | The test film uses the try-on version's real screens: they expose framing, contrast and CSS collisions |
| Checking only the timeline | The style is visual: read stills next to the reference's frames until they match |
| The generated skill names a built-in style, its folder or the reference | It never does: it is a style of its own |
| A new sound, music or voice | Only the existing sound effects; music and voice are the user's options |
