---
name: create-airy-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Airy explainer style: a 45–70 s SaaS explainer on a soft haze tinted by the brand. A flat illustrated person is swamped by the tools and messages their work brings; brand-coloured arcs sweep it all away and become the product's logo; the logo unravels into a strand with a white node per step of how it works; lines converge into one view; the product's real screens are dealt in on an app card, rows are highlighted and lifted, the app's answer writes in, a click fires confetti; the product floats as windows wherever the user works; one big reaction word; the person, happy, surrounded by the people they reached; the logo, a call to action and its click. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Airy explainer**: a story, not a tour. A person has a problem (too many tools, too many messages);
the product's brand sweeps it away; a simple diagram says how the product works; the product's real screens prove
it, close up; a word of delight; the person, relieved, with the people they serve; the logo and a call to action.
The first half is motion graphics on a soft haze tinted by the brand, joined by continuous morphs (dot → person →
ring → logo → strand → steps → lines → hub → node). The second half is the product's own UI on a floating app card,
cut on motion. All of the motion is in the skeleton's engine: you compose it from `play()` with one call per beat.
You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully framed invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** The UI's strings are copied verbatim from the source. The words the engine
   draws (chips, messages, step labels, the hub's line, the reaction word, the team's messages, the CTA) say what
   the product really does, in its own vocabulary (README, package description, landing page, the app's own
   copy). No numbers, speed claims, customers, integrations or features the repo doesn't have.

## The job

You get the path of a `job.json` (after `/create-airy-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `airy`: this skill. A demo's style never changes once it has a v1. |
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
always the 1280×800 stage. Auto zoom never applies to this style: the page moves its own camera. The engine cues the
sound effects (a sub whoomp on every change of shot and twice at the logo, a soft puff as a node or hub appears, a
swish on the fast pan, a cheer under the confetti, a click on every click); the app mixes them in.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is an Airy explainer, and its style can't change. For
another style, start a new demo and pick that style." For a render option, name the option in the Tools panel that does it. Asking for more or less motion, another screen,
other copy, a different order or dropping an act is not a style change: do it.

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
- Nobody answers questions: the run is headless. If the prompt is vague ("make a video of the product"), tell the
  story of its main value: the pain it removes, how it works in 3 steps, the one task that proves it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Writing the story", "Copying the UI", "Writing the beats",
  "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the reports screen", "Retiming to 60s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the story.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words:
   - **the pain**: who uses it and what piles up on them without it (the tools they juggle, the messages, the
     manual steps). This is the persona's orbit and clutter.
   - **how it works**: 3 steps (2–4), one or two words each, in the product's vocabulary (its pipeline, its main
     verbs). The steps' nodes.
   - **what comes together**: the sources it pulls in (its integrations, data sources, inputs) and the one thing it
     makes of them. The converging lines and the hub. Skip it if the product has no such idea.
   - **the proof**: one task in the product, end to end, on 2–3 real screens: what the app flags or finds, the
     piece the user opens, what the app writes or produces, the decisive click.
   - **where it lives**: other surfaces of the product (other screens, an extension, a widget, an email it sends),
     for the windows. Skip it if there are none.
   - **the outcome**: what the user's clients, team or readers get, as 3–5 short messages. The team.
   - **the ask**: its real call to action ("Get started", "Try it free", "Book a demo": the landing page's button)
     and its URL.
   The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen of the proof: its route file, the components it renders,
   the shared layout (shell, page header, empty state) and the design-system primitives. Also read anything that
   generates the strings it shows (status labels, messages, toasts). Copy strings verbatim; do not paraphrase
   product copy. Read only what these screens need: no up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, two
   example scenes, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "airy explainer" |
   | `PRODUCT` | The app's name, its URL (the end card shows it) and its real logo (its svg, or an `<img>` of the file `tools.image` copied) |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` tints everything the engine draws: the haze, the four arc colours, the chips, the CTA |
   | `ICONS` | Path data from the icon set the app actually uses (24-unit stroke paths: the engine draws them in tiles, nodes and the hub too) |
   | Google Fonts `<link>` | The app's font families (the UI), plus Poppins for what the engine draws. Set `--font-display` to the brand's display face instead only if it has one |
   If `--brand` is near-black or grey, set `--ai-sky` to a light accent the product really uses (or leave it: the
   engine then falls back to a soft blue).

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with
   its shell; the engine shows it as a floating app card (no browser bar). Reuse the skeleton's classes (`.app`,
   `.topbar`, `.sidebar`, `.main`, `.page`, `.pagehead`, `.card`, `.btn`, `.chip`, `.input`, `.stat`, `.row`) when they
   match the real components; add CSS only for components the skeleton lacks, derived from their real classes.
   Give an `id` to every element `play()` touches. Mark the **3–6 blocks that build in** when the screen arrives
   with `data-build` (in reading order), and a list whose rows should gather in with `data-stagger` on the rows'
   parent. **Put the whole task in the markup from the start**: what appears later (the app's answer, a status, a
   result card) is already in place with the `hidden` attribute, and `show()` brings it in. A row that `highlight()`
   tags gets an empty `<span data-tag></span>` where the chip belongs. Fill screens with consistent sample data (see
   [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with a voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, copy and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, the story's words and the other
   beats. A new step uses the same kind of beat as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A problem, a brand, how it works, the proof, a reaction, the outcome, the ask. Each act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Problem | 14 % | The persona (swamped) in an orbit of the tools they juggle, badges counting up; the camera pushes in and the messages and labels pile up round them (thinking) | `persona('swamped', { tiles })`, `clutter(items)` |
| 2 Brand | 8 % | Brand arcs race round them and close a ring; everything irises away to white; swooshes; the logo and the wordmark | `brand()` |
| 3 How it works | 19 % | The logo unravels into a strand with a node per step; lines from the sources converge into one view; the camera follows a line to the product's node | `steps(items)`, `converge(sources, hub)`, `node(icon, label)` |
| 4 The proof | 18 % | The app card is dealt in; the rows the app flags get outlined and tagged; up close; the pointer opens one; the next screen; the app's answer writes in; up close; the decisive click; confetti | `scene(n)`, `highlight()`, `focus()`, `tap()`, `show()`, `focus(…, { via: 'cut' })`, `confetti()` |
| 5 Everywhere | 10 % | Floating windows of the product, each with a badge, swapped in | `windows(items)`, `next()` |
| 6 Reaction | 5 % | One big word; the persona (wow) grows out of its round letter | `word(text)` |
| 7 More proof | 10 % | Another screen or two, cut on motion | `scene(n)`, `focus()`, `show()` |
| 8 Outcome | 5 % | The persona (happy); the messages they send spiral in and become the people they reached | `team(cards)` |
| 9 Logo + ask | 11 % | The ring again, the logo, the call to action and its click; hold | `logo({ cta, url })`, `wait(1800)` |

Drop or merge acts to fit: a 45 s cut keeps 1, 2, 3 (steps only), 4, 6, 8, 9; then drop 6, then shorten 4. Never
drop 1, 2, 4 or 9. Keep the beat lengths and the holds; never slow the motion down to fill time, add a beat
instead (another highlighted row, another screen, another window). The first half joins its beats without cuts, so
keep its order: `persona` → `clutter` → `brand` → `steps` → `converge` → `node` → `scene`. Any of them can be left
out (each beat starts cleanly from whatever is on stage), but the morphs only happen in that order.

**The words the engine draws.** Short and true:
- Tiles: the tools and channels the persona juggles: the product's own integrations' logos (`tools.image` them from
  the repo) or icons from `ICONS` for the kinds of work (mail, chat, files). 6–9 of them; badge counts only on 2–3.
- Clutter: 3–4 chips (2–3 words: queues, views, kinds of work in the product's vocabulary) and 4–8 messages
  (`name`: a sender or record name from the sample data; `text`: 2–5 words of what it asks for).
- Steps: 3 labels of 1–2 words. The hub: 2 short lines (`'Every entity,\nin one place'`). The node: the product's
  name, or its engine's name if the repo names one.
- The reaction word: one short word in capitals, ideally with an O (`WOW`, `DONE`, `SOLVED`).
- Team: 5 messages of 3–8 words, the kind of thing the product sends or produces for people, with sample names.
- The CTA: the product's own button text; the URL from the repo (homepage in `package.json`, the landing page).

## Engine API

Available inside `play()`. Each beat clears what the last one left unless it builds on it, so `play()` reads as a
list of beats. Every call awaits its own beat; add `wait(ms)` for the holds. A selector is looked up in what is on
stage first: the lifted copies, the windows, then the scene on screen, then every scene.

| Call | Beat | Time it takes |
|---|---|---|
| `persona(mood, { tiles })` | The deep haze; a coloured dot grows into a disc and the person (`mood`: `'swamped'`, `'thinking'`, `'wow'`, `'happy'`) opens inside it; `tiles` (up to 9: an icon, an `ICONS` entry, an `<img>`/svg string or `{ icon, badge }`) unfold from flat pills and spin into an orbit round them; badges pop and count up to `badge` over the next 2 s | 1400 |
| `clutter(items, { mood })` | The camera pushes in on the persona and swings; the tiles scatter and land wider; `items` (up to 4 `{ chip }` and 8 `{ name, text }`) burst out from behind the persona; a ripple; the crowd keeps drifting closer while the persona recedes. `mood` default `'thinking'` | 2700 |
| `feel(mood)` | Change the persona's mood (a quick cross-fade) | 0 |
| `brand()` | Brand pills race round the persona and close a ring; the scene blurs and irises away to white; burst arcs; four swooshes sweep in and gather; the ring becomes a pinwheel that slides left and hands over to the product's logo while the wordmark slides out from under it, right to left | 3800, or 3033 + 200 per letter of `PRODUCT.name` when longer |
| `steps(items)` | After `brand()`: the logo spins, comes back to the middle and unspools into ribbons that the camera follows right; otherwise a line draws in. The ribbons twist into a strand with a white node per step (`{ icon, label }`, 2–4; icon: 24-unit path data), each rising out of the strand with a colour disc, a second apart | after `brand()`: 4200 + 1000 per step after the first; otherwise 2830 + 1000 per step after the first |
| `converge(sources, hub)` | After `steps()`: the camera dives into the last node. White lines grow from up to 7 source tiles (icons) and converge into a hub (`hub.icon` drawn in the arc colours, `hub.label`: 1–2 lines split by `\n`) on a blue glow; the camera keeps drifting | 2040 (+600 after `steps()`, +250 after the logo or a screen) |
| `node(icon, label)` | The camera whips along a line out of the hub to the product's node: it opens as a lens, its face slides in (icon in marching colours, `label`); after `converge()` | 1930 |
| `scene(n, { via })` | Show screen `n` on the app card, its `[data-build]` blocks building in. `via`: `'deck'` (dealt in on coloured slabs while the camera whips right; the default after a diagram), `'arrive'` (swells in, still moving; the default after the persona, the word, the team or the windows), `'cut'` (a vertical whip cut; the default from a screen), `'swap'` (the content collapses up and the next screen builds in the same card) | deck 1510; arrive 900; cut 934; swap 850 |
| `highlight(sels, { tag })` | Rows the app singles out (a selector or a list): each gets a gold outline drawn on from the left and, with `tag`, a chip that slides open in its `[data-tag]` slot; 267 ms apart | 633 + 267 per row after the first |
| `focus(sels, { scale, via })` | Up close on what matters (a selector or a list). `'zoom'` (default): everything else blurs and fades, the pieces lift with a shadow, the camera zooms (2× by default) so they sit left of centre. `'cut'`: an ease-in zoom that cuts on its fastest frame to the piece centred and larger over a frosted screen | zoom 450; cut 940 |
| `show(sel)` | Bring in an element that has `hidden`: a box grows from its centre line with two comet strokes round its border, its text arrives as half-lines that swing level from the bottom up, its buttons rise in. A single line only swings in | box: 650, or 330 + 80 per half-line when longer; a line: 230 + 80 per half-line |
| `type(sel, text, ms)` | Typing into a `<span>`, one character every `ms` (45) | `text.length × ms` |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The pointer (a solid arrowhead) pops in from the lower right already moving, glides to the element, leaning into the move, and clicks: it squashes, throws shards, the element dips | `moveTo` ms + 80 (default 900); `click` 300 |
| `confetti()` | The payoff: a confetti cannon fires from the bottom-left corner 430 ms after the call. Call it right after the decisive click | 0 |
| `windows(items)` | Floating windows of the product (up to 4: `{ sel, badge }` a copy of an element, or `{ scene, badge }` a whole screen; `badge`: an icon) on the haze; the first comes forward, the next waits blurred at the back right | lead (≤ 250) + 630 |
| `next()` | The next window swaps in; the front one recedes, blurred, to the back left | 630 |
| `word(text, { mood })` | One big word whips in as a strip of white letters with a giant ghost behind; the persona (`mood`, default `'wow'`) grows out of its round letter, the frame punches in with a red shockwave, holds, punches again and whips out left | 3870 |
| `team(cards, { mood })` | A cut to the persona (happy) rising into place; up to 5 messages (`{ name, text }`) spiral in and flip open, then each becomes a person; the frame punches in; a ripple; sparkles | 3200 (+470 from a screen) |
| `logo({ cta, url })` | Everything blurs and shrinks away to white while the ring forms again and becomes the logo and wordmark. With `cta`, the logo lifts, the button grows from a line, `url` (default `PRODUCT.url`) rises under it, and the pointer glides in and clicks it. Hold `wait(1800)` after it | with `cta`: 6060; without: as `brand()` |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand: `boom`, `puff`, `cheer`, `swish`, `chime`, `pop`, `sparkle`. The engine cues its own; add one only where a moment has none | 0 |
| `wait(ms)` | Hold | ms |
| `hideCursor()` / `place(x, y)` | Hide the pointer / put it at a stage point | 0 |

Automatic, so you don't have to: each beat clears what it doesn't build on; the pointer hides when the card leaves;
the cameras drift through every hold (nothing is ever still); the haze changes with the act (deep blue round the
persona, pale for the product, white for the brand and the steps); the video's bars take the haze's edge colour.

**The real state change goes in `play()`**, right where the real app makes it: after the `tap()` that opens a row,
mark it selected the way the app does; after the click that sends, show the new state on the next screen. Set
classes and text from `play()` as the real component does; the engine only moves things.

**Pointer rules.** Click only what the real user clicks in this task, and only elements inside the stage (check the
click boxes in `tools.timeline`): after a `focus()`, tap a cell or a control of the lifted row, not the whole row,
which runs off the right edge. Hold ≥ 500 ms after a shot lands before the first `tap()`. `logo({ cta })` brings
its own pointer.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **Soft and airy.** Flat white surfaces with big soft shadows on a haze in the brand's hue; four accent hues
  round it. No hard edges, no neon, no 3D. Depth is blur and scale.
- **Never still.** Every hold drifts: a slow push, a pan, the clutter coming closer. Only the logo holds still.
- **Continuity in the story half.** Nothing cuts between `persona()` and `scene()`: each shape becomes the next.
  The product half cuts on motion: each shot pushes in, then cuts tighter or to the next screen at full speed.
- **A colour disc reveals every new thing.** A disc in an accent colour grows or rises, a white face slides over
  it. Don't add your own reveals.
- **Hold to read.** After a reveal, hold 600–1200 ms; after the logo and the end card, longer.
- **One of each.** One reaction word, one confetti, one CTA click per film.

Never transform `#stage`, `#rx-world`, `#ai-story`, a `.scene` or the layers yourself, and never add CSS animations
on whole screens: the engine owns the cameras. A component's own small transition (a toggle, a check, a tab
underline, its own spinner) is fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 45–70 s; the full film is about 60 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, screens and copy; change the holds, spread
  evenly. Shorter: trim holds toward the minimums below, then drop acts (7, then `converge`/`node`, then 5, then 6).
  Longer: lengthen holds a little, then add a beat (another screen, another window, another highlighted row);
  never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): the persona 1200–2000 ms (the badges count); the clutter 1200–2000; the logo
  700–1200; the steps 900–1400; the hub 900–1400; the node 300–600; a screen 500–900 before the first beat on it;
  a highlight 200–400; a focus 400–700 before a tap; a shown answer 800–1300; a window 900–1400; the team 500–900;
  the end card 1800–2500.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the voice-over carries the story (the words on
screen are only labels), so most beats have one.

- 6–10 captions in a 60 s film, one per beat or two, each one short spoken sentence of at most 12 words, in the
  product's terms: "Month-end close means juggling every tool at once." Never repeat the on-screen text, never a
  claim the screen doesn't back.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 12
  words 6.6 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.
- **Silence for the big moments:** `hush()` before `brand()` and before `word()`; `logo()` hushes itself. The music
  and the whoomp carry them.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included. Check the duration
   against the target, and that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (12–18 times): 1.3 s
   into `persona()`, 2.6 s into `clutter()`, 3.8 s into `brand()`, the last step's node settled, 1.8 s into
   `converge()`, the end of `node()`, 1 s after each `scene()`, the end of each `highlight()` and `focus()`, after
   each `show()`, 0.8 s after `confetti()`, after each window lands, 1.4 s into `word()`, 3 s into `team()`, and the
   end card. It writes PNG stills composed the way the video will look and prints their paths. **Read every PNG**
   (Codex: open each with `view_image`).
3. **Check each still:** the tiles show real icons or logos (no empty squares, no huge or tiny glyphs); the clutter's
   chips and messages are legible and true; the wordmark is the product's name and its logo is the real one; step
   labels and the hub's lines are whole inside their circles; the app card shows the real screen (shell, copy,
   data); the highlighted rows and their tags are the ones the app flags; what `focus()` lifted is sharp and in
   view; the text `show()` wrote is whole; the pointer sits on what it clicks; the windows show real UI at a
   readable size; the reaction word reads; the team's messages are true; the CTA and URL are the product's; no
   `REPLACE:` text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800.** A scene is the app at **1200×750**; transcribe the app as it renders in a
  1200px-wide browser (its breakpoints apply). The card shows it at 0.92 in the middle of the stage.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to their
  parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a name, an
  initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo shows:
  copy the helper verbatim into the page's script and call it there. The badge counts, the clutter and the team's
  messages use the same sample names and records as the screens.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon for a real one or leave an image out. The persona and the team are the engine's own illustrations: never
  replace them with photos.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. What the engine draws uses `--font-display`
  (Poppins).
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock, so
  `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from `new Date()`.
  CSS transitions and animations, `element.animate`, timers and `requestAnimationFrame` all run on that clock.
  No `<video>`, no `animation-timeline`, no SMIL.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, and no `filter: blur()` or big `box-shadow` blurs
  you add on large areas. The engine's layers are already budgeted.
- **Captions cover the stage's bottom 120 px** (y > 680) while they are up. Keep what a beat is about above it.

## Pitfalls (all of these bite)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them: every container that holds an icon needs
  `width`/`height` on its `svg`. Icons you pass to the engine (tiles, steps, the hub, the node, badges) are sized
  by the engine; pass 24-unit path data or a whole `<svg>`.
- **Styles that depend on an ancestor.** `focus()` and `windows()` copy elements out of their page: a style that
  comes from a parent selector (`.feed .msg`) is lost on the copy. Give the elements you lift their own classes.
- **Content that isn't in the markup.** `show()` only reveals what is there with `hidden`. Write every later state
  into the scene from the start.
- **No `data-build` blocks.** A screen with none arrives all at once and looks dead: mark its 3–6 main blocks.
- **Ids you copy.** After `focus()` selectors find the lifted copy first, which is what you want for `tap()`; what
  you change in the copy isn't in the screen when the next shot shows it. Make the change in the scene too.
- **Long labels.** Step labels, the hub's lines and the node's label sit inside circles: keep them short, or they
  run out.
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered", an integration the repo doesn't have. The
  clutter, the steps, the hub, the team and the CTA are still transcriptions: of the product's own words.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
