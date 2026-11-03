---
name: create-kinetic-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Kinetic tour style: a 50–80 s feature tour told in kinetic type, on white with black interludes. A question builds word by word in short hard-cut lines, sparkles and a halo round it; the product's real screen rises over a brand glow and the cursor clicks; the old way flashes past as tiles; a promise with its giant echo; the product's mark spins beside a roller of what it does; then feature after feature, each a headline over the real screen in 3D with one move (a piece lifted out, a close-up on a strip of controls and a click, an orbit, a chart drawing, a brand ring); split cards that roll through reassurances; a stat line on a faint grid; a run of short lines on black (one typed, one in rising letters); a tagline with a hand-drawn underline and a colour wave; the logo and a fade to black. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Kinetic tour**: a tour of the product's features, told in type. One short line of words at a time,
building word by word, cut hard against the product's real screens floating in 3D under a headline. Each feature is a
headline, a real screen and one move. Most of the film is white; two stretches are black. Nothing is ever still:
lines settle and drift, windows slide in and keep turning, every cut lands while things are still moving. All of
that motion is in the skeleton's engine: you compose it from `play()` with one call per beat. You never hand-write
keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully framed invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** Headlines say what the product really does, in the product's own vocabulary:
   its README, package description, landing page and UI copy are the sources. No numbers, speed claims, customers,
   integrations or features the repo doesn't have. A stat line ("Close **3 days** sooner.") only with a number the
   repo or its landing page states.

## The job

You get the path of a `job.json` (after `/create-kinetic-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `kinetic`: this skill. A demo's style never changes once it has a v1. |
| `prompt` | What to show (v1) or what to change (v2+). `""` means only the Length changed: retime (see [Length](#length)). |
| `history` | This demo's earlier prompts, oldest first (at most 5). Context only: `previous` already does all of them. |
| `images` | Pictures the user attached to this prompt as reference (absolute paths, often none). See below. |
| `previous` | The latest version's `index.html`. Absent for v1. Read-only. |
| `out` | The file you write. It already holds the skeleton (v1) or a copy of `previous` (v2+). |
| `reply` | Where you answer a prompt the page can't do (see below). Write it only then. |
| `length` | Target length in seconds, or `null` for Auto. |
| `options`, `changed` | The user's render options and which of them changed. Information only, see below. |
| `repo` | The user's project. Read-only. |
| `progress` | The progress file. Write to it only through `tools.progress`. |
| `tools` | Shell commands: `progress`, `timeline`, `frames`, `image`. Run each exactly as given and append your arguments. |

**Reference images.** Read every file in `images` before you plan: the prompt says what they are for (a screen to
start from, a moment to recreate, a brand, colours or a look to match). They add to the source and never replace
it: screens are still transcribed from `repo`. They can't go in the page (`tools.image` copies only from `repo`), so
carry over what you see in them instead.

Voice, music, caption style, format (16:9, 9:16, 1:1) and frame rate are applied by the app at render time. Never
build them into the page: no audio elements, no caption drawing, no re-layout for a portrait format. The page is
always the 1280×800 stage. Auto zoom never applies to this style: the page moves its own camera. The style's sound is
the music: the engine cues no sound effects (a click is heard on each click).

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is a Kinetic tour, and its style can't change. For another
style, start a new demo and pick that style." For a render option, name the option in the Tools panel that does it.
Asking for more or less motion, other headlines, another screen, a different order or more or less black is not a
style change: do it.

What you can do:
- Change only `out` (and its `assets/`, through `tools.image`), and write `reply` only in the case above. `tools.frames`
  writes stills into its own folder. Never touch `previous`, another `v<N>` folder, or anything in `repo` (writes
  there are denied).
- Your tools depend on the agent running you:
  - Read, Glob, Grep, Write and Edit (Claude Code): Bash runs only `ls`, `wc` and the `tools` commands. Everything
    else is refused (`node -e`, `cat`, `cp`, `mkdir`, `grep`, `ffmpeg`, …): read with Read, Glob and Grep; write
    with Write and Edit.
  - A shell and `apply_patch` (Codex): the shell is sandboxed (writes only in the working folder, no temp dirs, no
    network). Read with `rg`, `ls` and `sed -n`; change `out` and write `reply` with `apply_patch`, never with a
    redirect, a heredoc or a script. `tools.timeline` and `tools.frames` have Replix render outside the sandbox
    and can take minutes: run them with a 10-minute timeout.
- Nobody answers questions: the run is headless. If the prompt is vague ("make a video of the product"), tour its
  main features: the question it answers, the work it replaces, and 4–6 features on real screens.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Picking the features to show", "Copying the UI", "Writing the headlines",
  "Cutting the beats together", "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the reports feature", "Retiming to 60s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the story.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words:
   - **the question**: "What if your [the user's work] could [the product's main verb] [how]?", cut into 3–5 lines
     of 1–3 words.
   - **the old way**: the work the product replaces (spreadsheets, inboxes, manual checklists), as 3 tiles of 1–2
     words and a staccato caption of three adjectives ("Manual. Repetitive. Slow."). Skip it if the repo doesn't
     say what the product replaces.
   - **the promise**: what it does at once ("What if it could *categorize every transaction*").
   - **what it does while it works**: 3–5 steps it really runs ("Reading the *Trial balance*..."), for the roller.
   - **the features**: 4–6, each with the real screen that shows it, one element to lift or close in on, and the one
     click a user makes there. Each gets a headline: verb-led, its key noun last ("Review every _AI category_").
   - **the reassurances**: 2–3 short true statements about control or safety, for the split cards. Skip them if the
     product has none.
   - **the benefit run**: 4–6 short lines for the black stretch near the end, bookended by "Never …".
   - **the tagline**: a rational promise with one word to underline ("Close every month / *on time*") and an
     emotional one ("Sleep easily and / close continuously"), or the product's own tagline.
   The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen: its route file, the components it renders, the shared
   layout (shell, page header, empty state) and the design-system primitives. Also read anything that generates the
   strings it shows. Copy strings verbatim; do not paraphrase product copy. Read only what these screens need: no
   up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, two
   example scenes, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "kinetic tour" |
   | `PRODUCT` | The app's name and its real logo mark (its svg, or an `<img>` of the file `tools.image` copied). The spinner, the end card and the topbar use it: a square or round mark spins best |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` drives every colour the engine draws: key words, rims, halo, sparkles, pill, cards, rings |
   | `ICONS` | Path data from the icon set the app actually uses |
   | Google Fonts `<link>` | The app's font families (the UI), plus Inter for the type. Set `--font-display` to the brand's display face instead only if it has one |
   If `--brand` is near-white, grey or near-black, set `--kt-acc` to a colour the product really uses (its accent,
   its link colour): the engine needs a mid-tone for type on white and on black. Otherwise leave it `auto`.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with
   its shell; the engine wraps it in a rimmed window and poses it. Reuse the skeleton's classes (`.app`, `.topbar`,
   `.sidebar`, `.main`, `.page`, `.pagehead`, `.tabs`, `.card`, `.btn`, `.chip`, `.input`, `.stat`, `.row`) when they
   match the real components; add CSS only for components the skeleton lacks, derived from their real classes. Give
   an `id` to every element `play()` touches: what you lift, the strip a macro closes in on, click targets, charts.
   Fill screens with consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with a voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, headlines and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, headlines and the other beats. A
   new feature uses the same kind of beat as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A question, the old way, a promise, a tour of features, a run of short lines on black, a tagline, the logo. Each
act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Hook | 7 % | The question in 3–5 short hard-cut lines, sparkles round the first two, a halo and rings round the last | `line(…, { sparkles })` ×2, `line(…, { rings })` |
| 2 Reveal + old way | 7 % | The product's screen rises over a brand glow, the cursor clicks once; then the old way as tiles | `scene(n, { via: 'rise', halo: true })`, `tap()`, `tiles(items, caption)` |
| 3 Promise | 8 % | "What if it could [promise]" with its giant echo; the mark spins beside a roller of what it does | `line(…, { giant: true })`, `working(label, items)` |
| 4 Features | 55 % | 4–6 features: headline + real screen + one move; 2–3 of them on black; mid-act one split-card roller and one stat line | `feature()`, `lift()`, `macro()` + `tap()`, `orbit()`, `draw()`, `ring()`, `dark()`/`light()`, `split()`, `line(…, { grid: true })`, `pill()` |
| 5 Benefit run | 13 % | On black: a typed line, short lines, a feature or two, a line in rising letters, "Never …" | `dark()`, `typed()`, `line()`, `feature()`, `letters()` |
| 6 Tagline | 5 % | On white: two 2-row lines, one underlined, one with a colour wave | `light()`, `line('…\n…', { underline })`, `line('…\n…', { shine: true })` |
| 7 Logo | 5 % | The mark spins in, the name arrives, the frame fades to black | `logo()` |

Drop or merge to fit: a 50 s cut keeps 1, 2 (no tiles), 3 (`working` only), 4 with 4 features, 5 with 3 lines, 6
with one line, 7. Keep the beat lengths and the holds; never slow the motion down to fill time, add a feature
instead. Every feature gets exactly one move (a lift, a macro and its click, an orbit, a chart, or the ring), and
consecutive features use different moves and poses.

**Light and dark.** The film is white with two black stretches: 2–3 features in the middle of act 4 and the whole
benefit run (about a quarter of the film). `dark()` and `light()` take effect at the next beat's cut, never in the
middle of a beat; put them right before the beat that should change.

**Copy.** Fragments, not sentences, except the stat line and "Never miss a …".
- Statement lines (`line()`): 1–4 words, at most ~26 characters, one row. Headlines (`feature()`): 3–7 words, at most
  ~40 characters, verb-led, the key noun phrase last. Two-row tagline lines: up to ~24 characters a row.
- The colour grammar, one emphasis per line, usually the last 1–2 words:
  - `*word*` brand: the subject or key noun on white ("*AI Agent*", "See if *New Hires* are falling behind").
  - `_word_` brand italic: the feature's noun in the second half of the film and on black ("Review every _AI category_").
  - `/word/` italic in ink (white on black): the rest of a line set all in italic on black ("/Of your/ _best work_").
  - `**word**` brand bold italic: a number in the stat line ("You'll be **$2.3M** off in Q4.").
  - plain: ink.
- Title Case marks an emphasised word mid-line ("Could *Optimize*"); function words stay lower case.
- "What if…" opens the hook, the promise and one feature. The benefit run opens and ends with "Never …".

## Engine API

Available inside `play()`. Each beat cuts what the last one left (it accelerates out and is gone on one frame)
unless it builds on it, so `play()` reads as a list of beats. Every call awaits its own beat; add `wait(ms)` for the
holds. A selector is looked up in what is on stage first: the lifted pieces, then the screen on stage, then every
screen. "Exit" is the time the last beat's content takes to leave: 360 after a statement, 330 after a window, the
split cards or the tiles, 300 after a two-row line or `letters()`, 420 after `typed()`, 270 after `working()`, 0 for
a `via: 'cut'`.

| Call | Beat | Time it takes |
|---|---|---|
| `line(text, { sparkles, rings, giant, grid, shine, underline, size, gap })` | A statement alone, centred: hard cut in close (1.9×), words rising in one by one with their blur clearing, the camera settling and drifting back. The film's first line holds close while it builds, then pulls back. A `\n` makes two rows: the second joins from below (a tagline). Options: `sparkles` (brand stars swoop round it), `rings` (a halo and two rings open behind it), `giant` (the same words, huge and tinted, sweep in behind it), `grid` (a faint brand grid behind it: the stat line), `shine` (a brand band sweeps the letters), `underline: 'word'` (a hand-drawn brand stroke under that word) | exit + (words − 1) × 123 (100 past 5 words) + 320; two rows: exit + (row 1 words − 1) × 123 + 687 |
| `feature(n, text, { via, pose, scroll })` | A feature: screen `n` as a window in 3D with the headline over it, the words sliding in from the right 83 ms apart. `via`: `'slide'` (the default: it arrives sliding left), `'rise'`, `'turn'` (turns in from edge-on; the last window turns out), `'cut'`. `pose`: `'front'` (the default: large, running off the right and the bottom), `'right'` (further right), `'left'` (shows the screen's right side), `'tilt'` (lying back), `'hero'` (a strong diagonal). The same `n` again keeps the window: the old headline leaves, `scroll` px moves the screen up to show its lower part (flat poses only), the new headline builds | exit + max(arrival, 716 + (words − 1) × 83), arrival: slide 900, rise 630, turn 700, cut 400; same window: (scroll ? 450 : 200) + the headline's 716 + (words − 1) × 83 |
| `scene(n, { via, pose, halo })` | Screen `n` as a window without a headline, bigger. `via`: `'rise'` (the default: up from below), `'slide'`, `'turn'`, `'cut'`; `pose` as above plus `'full'` (the default: the whole window). `halo: true`: a brand glow blooms behind it (the product's first look) | exit + rise 630, slide 900, turn 700, cut 400 |
| `lift(sel, { as, scale })` | A piece of the screen on stage is lifted toward the camera, larger, while the window behind softens. `as`: `'card'` (a brand rim and glow: a table block, a chart, a form), `'alert'` (a brand outline: a banner, a notice, the app's answer), `'row'` (a brand outline fading right, the rest of the screen dims: a row the app flags) | card 700, alert 860, row 300 |
| `macro(sel, { scale })` | A close-up: the camera cuts close on one strip of the screen (its tabs, a toolbar, a banner's buttons, a row's actions) and settles sideways. Click inside it with `tap()`; the next beat cuts away | 650 |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The glove glides in on a shallow arc (from the lower right when it was hidden) and clicks: it squeezes toward its fingertip, the element presses in | `moveTo` ms + 80 (default 600); `click` 360 |
| `orbit({ ms })` | The window turns slowly to a strong diagonal (the camera orbits it); lifted pieces drop first | ms (default 1600) |
| `draw(sel, { ms })` | A chart in the screen draws itself: its stroked lines draw left to right, its dots pop as the lines reach them, `[data-bar]` elements grow from the bottom | ms (default 1300) |
| `ring()` | The window snaps square to the camera and a brand ring bursts out from behind it | 640 |
| `pill(word)` | On the statement on stage, the glove presses one of its words: the word squashes and lands on a brand pill with a ripple | 1243 |
| `tiles(items, caption)` | The old way: up to 3 tiles (`{ icon, label }`: an `ICONS` entry or a real logo's `<svg>`/`<img>`; a 2-line label with `\n`) zoom out into a row, a staccato caption rises under them, the middle tile is picked | exit + 1400 |
| `working(label, items)` | The product's mark slams in and spins; `label` types on its left ("FinAI Review..."); a brand guide line draws through it; `items` (3–5 steps, `*key words*` in brand) roll up on its right, one every 0.9 s | exit + 600 + 900 × items |
| `split(lines, { label })` | Split cards: a white card with the spinning mark and the typed `label`; a brand card slams in beside it and rolls through `lines` (2–3 short statements), one a second | exit + 1470 + 1000 × (lines − 1) |
| `typed(text, { cps })` | On black (or white): a short line typed letter by letter with a block caret, brand at its start fading to the ink; past half way the camera punches in on the caret and follows it | exit + characters × 1000 / cps (cps 12) + 300 |
| `letters(text)` | A line whose letters rise in, shuffled, while it settles | exit + 620 |
| `dark()` / `light()` | The next beat cuts to black / to white (background, type, rims and the video's bars) | 0 |
| `logo()` | The end card: the mark slams in spinning, the lockup slides left as the name arrives letter by letter in the brand and settles to ink, a hold, then the frame fades to black. It hushes the caption and switches to white itself. Nothing comes after it | 4137 |
| `type(sel, text, ms)` | Typing into an input on the screen, with a caret | characters × ms (45) |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand (`swish`, `whoosh`, `pop`, `chime`, `sparkle`). The style has none of its own; add one only where a moment needs it | 0 |
| `wait(ms)` | Hold (everything keeps drifting) | ms |
| `hideCursor()` / `place(x, y)` | Hide the glove / put it at a stage point | 0 |

Automatic, so you don't have to: every beat cuts what it doesn't build on; the glove hides on each cut; statements
size themselves (1 word 106 px down to 70 px for 7) and shrink to fit; headlines shrink to fit 1100 px; windows keep
drifting; the edges of the stage fade into the background; the video's bars follow white and black.

**The real state change goes in `play()`**, right where the real app makes it: after the `tap()` that opens a row,
open it the way the app does (a class, a drawer); after the click that applies, show the applied state. The engine
only moves things.

**Pointer rules.** Click only what the real user clicks in this flow, 3–5 times in a film, and only elements inside
the stage (check the click boxes in `tools.timeline`). Prefer a `macro()` before a click on a small control: the
close-up makes the click read. Hold ≥ 400 ms after a window or a macro lands before the first `tap()`.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **Type first.** One line at a time, words landing one by one; the line's last words carry the emphasis. A beat
  that is all type is cut close and settles back; nothing fades out, every line leaves on a cut.
- **Screens are real and in 3D.** A window with a brand rim along its top, larger than life, running off the frame;
  headlines sit over it. A feature moves once: a piece lifts toward the camera, the camera closes in on a strip and
  the cursor clicks, the window orbits, a chart draws, or a ring bursts behind it.
- **Cut on motion.** What leaves accelerates into the cut; what arrives is already moving and settles. Light and dark
  change only on a cut.
- **Never still.** Every hold drifts. Only the logo holds still before the fade.

Never transform `#stage`, `#rx-world`, `.kt-win`, a `.scene` or the layers yourself, and never add CSS animations on
whole screens: the engine owns the camera. A component's own small transition (a toggle, a check, a tab underline,
its own spinner) is fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 50–80 s; a full tour of 5 features is about 65 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, headlines and screens; change the holds, spread
  evenly. Shorter: trim holds toward the minimums below, then drop a feature, then the tiles, then the split cards.
  Longer: lengthen holds a little, then add a feature or a benefit line; never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): a statement 400–700 ms (the hook's lines 400–500); a feature 400–700 before its
  move and 500–900 after; a lift 600–900; a macro 200–400 before its click and 300–500 after; the tiles 500–700; the
  stat line 500–800; a benefit line 400–700; a tagline 700–1000.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the type on screen is the headline; the voice-over
says the plain sentence behind it, so most acts have one.

- 6–10 captions in a 60 s film, one per feature or act, each one short spoken sentence of at most 12 words, in the
  product's terms: "Every transaction gets a category and a confidence." Never repeat the on-screen words verbatim,
  and never a claim the screen doesn't back.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 12
  words 6.6 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.
- **Silence for the hook and the end:** start the first caption at the product's first screen, `hush()` before the
  tagline; `logo()` hushes itself.
- **Captions over white type wash out.** The default caption is white text with a soft shadow: it reads over screens
  and on black, but over a white statement beat (`line()` with `giant` or `grid`, `working()`, `split()`) it turns to a
  grey smear. Time captions so they sit over `scene()`/`feature()` beats and the black stretch, and `hush()` before a
  white statement beat that lasts longer than a second.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, the duration) and warnings. Fix every warning, the `motion:` ones included. Check the duration against the
   target, and that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (12–18 times): the end
   of each hook line, 0.8 s into the first `scene()`, the tiles, the promise with its echo, 2 s into `working()`, the
   end of each feature's headline, the end of each `lift()`, 0.2 s after each click, 1 s into `split()`, the stat
   line, a black feature, the typed line, the tagline, and 2 s into `logo()`. It writes PNG stills composed the way
   the video will look and prints their paths. **Read every PNG** (Codex: open each with `view_image`).
3. **Check each still:** every line is one line (or the two rows you wrote), whole and readable, with no clipped
   letters; headlines don't run into the window's rim; the screens read as the real app (shell, copy, data) and what
   a feature is about sits in the visible part (the poses crop the right and the bottom of the screen); lifted pieces
   show their content whole; the glove sits on what it clicks; the tiles show icons and labels; the end card shows the
   real logo and name; no `REPLACE:` text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800**, pure white or pure black. A scene is the app at **1200×750**; transcribe the app as
  it renders in a 1200px-wide browser (its breakpoints apply). Under a headline the window shows the screen at about
  1.2× from its top left: what a feature is about belongs in the screen's top half and left two thirds (or pick
  `pose: 'left'` for something on the right). Content below 750 px is cut off.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to their
  parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a name, an
  initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo shows:
  copy the helper verbatim into the page's script and call it there.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon for a real one or leave an image out.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. What the engine draws uses `--font-display`
  (Inter, regular, its key words medium).
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock, so
  `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from `new Date()`.
  CSS transitions and animations, `element.animate`, timers and `requestAnimationFrame` all run on that clock.
  No `<video>`, no `animation-timeline`, no SMIL.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, and no `filter: blur()` or big `box-shadow` blurs
  you add on large areas. The engine's layers are already budgeted.
- **Captions cover the stage's bottom 120 px** (y > 680) while they are up. Keep a clicked element out of that band
  while a caption shows.

## Pitfalls (all of these bite)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them: every container that holds an icon needs
  `width`/`height` on its `svg`.
- **Lifting the wrong thing.** `lift()` copies the element: a whole page section comes out small and unreadable, a
  hidden element or an empty box comes out blank (the engine warns). Lift a card, a table block, a row, a banner, a
  chart: something 200–1000 px wide that the screen shows. The copy lands above the captions' band, so a piece from
  the bottom of the screen jumps up to it: prefer pieces from the screen's upper half.
- **Styles that depend on an ancestor.** The lifted copy leaves its page: a style that comes from a parent selector
  (`.feed .msg`) is lost on the copy. Give the elements you lift their own classes.
- **Ids you copy.** After `lift()`, selectors find the lifted copy first, which is what you want for a `tap()` on it;
  what you change in the copy isn't in the screen. Make the change in the scene too.
- **A click target off the stage.** The poses crop the screen's right and bottom: check the click boxes; change the
  pose or use a `macro()`.
- **Too many words.** A statement over 4 words shrinks and stops reading as a hook; a headline over 7 words shrinks
  below the window's scale. Split it into two beats.
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered" when the repo doesn't say it. The hook, the
  tiles, the roller, the reassurances and the tagline are still transcriptions: of the product's own claims.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
