---
name: create-sky-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Sky story style: a calm 45–70 s story told in words on an off-white canvas. The thing the user's work starts from writes itself and its key phrases light up as they leak into other tools; windows, messages and people pile up; one line says what goes wrong; a question over a diagram says what could be; a giant word introduces the product, whose logo opens onto a sky of clouds; the real screens rise out of the clouds and play in close-ups cut on motion, with a second chapter on a warm wallpaper; a closing thought, and the logo on the clouds. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Sky story**: a product told as a short essay. It opens on what the user's work starts from (a plan, a
brief, an invoice, a spec) writing itself on a calm off-white page; the parts that matter light up as they leak into
other tools; windows, messages and people pile up around it. One line names the problem, a question over a diagram
names the wish, and the product is introduced by name, its logo opening onto a sky of clouds. Then the product's real
screens rise out of the clouds and play in close-ups, cut on motion; a second chapter runs on a warm wallpaper. A
closing thought, and the logo on the clouds again. All of the motion is in the skeleton's engine: you compose it from
`play()` with one call per beat. You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully framed invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** The UI's strings are copied verbatim from the source. The words the engine
   draws (the document, the highlights, the cards, the lines, the diagram, the tagline) say what the product really
   does and what its users really juggle, in the product's own vocabulary (README, package description, landing
   page, the app's own copy). No numbers, speed claims, customers, integrations or features the repo doesn't have.

## The job

You get the path of a `job.json` (after `/create-sky-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `sky`: this skill. A demo's style never changes once it has a v1. |
| `prompt` | What to show (v1) or what to change (v2+). `""` means only the Length changed: retime (see [Length](#length)). |
| `history` | This demo's earlier prompts, oldest first (at most 5). Context only: `previous` already does all of them. |
| `images` | Pictures the user attached to this prompt as reference (absolute paths, often none). See below. |
| `previous` | The latest version's `index.html`. Absent for v1. Read-only. |
| `out` | The file you write. It already holds the skeleton (v1) or a copy of `previous` (v2+), and its `assets/` folder already holds the sky photo (`assets/sk-sky.jpg`). |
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
one sound the style has (a crisp double tick as a badge, a card, a chip, the logo or a toast pops in); the app mixes
it in, and adds a click on every click.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is a Sky story, and its style can't change. For another
style, start a new demo and pick that style." For a render option, name the option in the Tools panel that does it.
Asking for more or less motion, another screen, other copy, a different order or dropping an act is not a style
change: do it.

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
  story of its main value: what the work starts from, where it scatters today, the one workflow in the product that
  keeps it together.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images in `assets/` next to it: the sky photo the skeleton ships
  (`assets/sk-sky.jpg`, never remove or rename it) and the ones `tools.image` copied.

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
   - **the artefact**: the one thing the user's work starts from or revolves around (a plan, a brief, an invoice, a
     spec, a campaign, a ticket), with a title, an id or a name, and 4–6 short clauses of what it holds. Take its
     shape from the product's own data model (the record's fields) and its sample data.
   - **the leak**: 3–5 phrases of that artefact that end up somewhere else today, and where (the tools the
     product's users juggle: mail, chat, sheets, docs; or the integrations the product replaces or connects).
   - **the scatter**: what piles up around the user without the product: 1–2 windows of the tools the work lives in,
     5–10 messages and notifications (each a title and a line), 1–3 people asking for things. Names and records
     come from the sample data you use on the screens.
   - **the line**: one parallel pair that names the problem: "The <work> keeps <moving>." / "The <thing that's
     missing> doesn't." The second keeps the first word of the first.
   - **the question**: "What if every <unit> stayed <the benefit> from day one?", over a diagram of the artefact
     (the hub) and 4–6 of its parts (the chips).
   - **the tagline**: the product's own category or tagline, 3–5 words ("A Salesforce-native platform.").
   - **the tour**: 2–3 workflows in the product, each 2–3 real screens: what the user opens, the button, the form or
     modal, what they type, the result (a toast, a status, a new row). One of them can be the product's assistant or
     AI feature, introduced by a question: "Need to <do the job>?".
   - **the thesis**: a closing thought in two lines that calls back to the problem's word: "Because <the outcome>
     shouldn't begin / where <the missing thing> ends."
   The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen of the tour: its route file, the components it renders,
   the shared layout (shell, page header, empty state) and the design-system primitives. Also read anything that
   generates the strings it shows (status labels, messages, toasts). Copy strings verbatim; do not paraphrase
   product copy. Read only what these screens need: no up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, two
   example scenes, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "sky story" |
   | `PRODUCT` | The app's name and its real logo (its svg, or an `<img>` of the file `tools.image` copied). The logo sits in a white disc on the sky: if it is white or very light, use its dark or coloured variant |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` sets the accent of everything the engine draws: the highlights, the accent words, the diagram, the giant word's ink |
   | `ICONS` | Path data from the icon set the app actually uses (24-unit stroke paths) |
   | Google Fonts `<link>` | The app's font families (the UI), plus Inter and Poppins for what the engine draws |
   If `--brand` is near-black or grey, set `--sk-accent` to a light accent the product really uses (or leave it:
   the engine then falls back to a sky teal).

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with
   its shell; the engine shows it in a frosted window (no browser bar). Reuse the skeleton's classes (`.app`,
   `.topbar`, `.sidebar`, `.main`, `.page`, `.pagehead`, `.card`, `.btn`, `.input`, `.row`, `.chip`, `.modal`,
   `.toast`) when they match the real components; add CSS only for components the skeleton lacks, derived from their
   real classes. Give an `id` to every element `play()` touches. **Put the whole task in the markup from the start**:
   what appears later (a modal, a toast, a message, a result) is already in place with the `hidden` attribute, and
   `show()` brings it in. A modal is a direct child of the `<section>`, so the engine can wash the screen under it.
   Fill screens with consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with a voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`, and its `assets/` folder a copy of the previous version's. Edit it; don't
rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, copy and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, the story's words and the other
   beats. A new step uses the same kind of beat as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A third story, a half product, the rest brand: the problem is shown before it is told, the product is introduced
by name, and its screens prove it. Each act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 The artefact | 11 % | It writes itself on white; the camera punches in; its key phrases light up and the apps they leak into pop up beside them | `doc(…)`, `marks(items)` |
| 2 The scatter | 12 % | Windows of the tools it lives in rise in; messages land on top, people glide in and ask; everything washes back | `pile(items)` |
| 3 The line | 5 % | "The work keeps moving." over the washed pile, then "The visibility doesn't." | `line(text)`, `line(text, { keep: 1 })` |
| 4 The question | 6 % | A hub and its parts on turning orbits; "What if …" builds under it in two lines | `orbit(hub, chips, question)` |
| 5 The reveal | 6 % | A giant "Meet", "Meet <name>", the sky opens, the logo, the tagline | `meet(tagline)` |
| 6 The tour | 47 % | The window rises out of the sky; close-ups pushed into, panned along, cut on motion; clicks, a form, typing, a toast. Midway a question on white ("Need to …?") opens a second chapter on the warm wallpaper | `scene()`, `focus()`, `track()`, `tap()`, `type()`, `show()`, `hide()`, `line()`, `scene(n, { on: 'wall' })` |
| 7 The thesis | 6 % | "Because <x>" huge, cut to "Because <x> shouldn't begin", then "where <y> ends." | `line(…, { big: true })`, `line(…, { keep })`, `line(…)` |
| 8 The sign-off | 7 % | The line shrinks to a point, the sky opens, the logo and "This is <name>." | `end()`, `wait(2200)` |

Drop or merge to fit: a 45 s cut keeps 1 (`doc` and `marks` with 3 phrases), 2, 3, 5, one workflow of 6, 7 and 8;
then drop 4. Never drop 1, 5, 6 or 8. Keep the beat lengths and the holds; never slow the motion down to fill time,
add a beat instead (another phrase, another close-up, another workflow). The first half has an order its cuts are
built for: `doc` → `marks` → `pile` → `line` → `line({ keep })` → `orbit` → `meet` → `scene`. Each beat starts
cleanly from whatever is on stage, but the transitions are tuned to that order: the pile swirls away under the first
line, the line flies through into the diagram, a ring rises out of the diagram into the reveal, the window rises out
of the reveal's sky.

**The words the engine draws.** Short and true:
- The artefact: a title (2–4 words), a meta (its id or its counterparty), 4–6 clauses of one line each,
  `<b>Label:</b>` then a plain sentence. Its sample record is the one the tour works on.
- The highlights: 3–5 phrases copied exactly from the clauses (2–6 words each, inside one clause), each with 1–3
  icons of where that part ends up (an integration's logo `tools.image` copied from the repo, or an `ICONS` path).
- The pile: 1–2 sheets (a title, a host-like `url`, 3–6 rows of short cells), 5–10 cards (`title` 2–5 words like a
  subject line or "6 new messages", `text` one short line, `tag` like "Unread" on one or two), 1–3 people (a sample
  name, 2–4 words they ask: "Posted it?").
- The lines: one sentence each, at most 8 words and ~40 characters. `*word*` marks the accent (one phrase per
  line: the payoff word or the object), `|` splits a line into two phrases that build one after the other.
- The diagram: the hub's label (the artefact, 1–2 short lines with `\n`), 4–6 chips (1–2 words: its parts), the
  question in two lines of 3–5 words, the hook ("*What if*") and the benefit word accented.
- The tagline: 3–5 words, the product's own category ("A Salesforce-native *platform.*").

## Engine API

Available inside `play()`. Each beat leaves what was there the way the style cuts (on motion, never a dissolve) and
builds its own, so `play()` reads as a list of beats. Every call awaits its own beat; add `wait(ms)` for the holds.
A selector is looked up in the scene on screen first, then in every scene.

| Call | Beat | Time it takes |
|---|---|---|
| `doc({ title, meta, clauses })` | On white: the title pops word by word in the accent and inks from the right; the camera pulls back from it to the whole page while the clauses (up to 6) pop one every 167 ms, rise and ink left to right; the last three fade down the page | 2070 (5 clauses: 2200; 6: 2370) |
| `marks(items)` | After `doc()`: the camera punches in on the page and everything greys; each phrase (`{ text, icons }`, up to 5, `text` exactly as in a clause) gets a pale accent highlight swept on like a text selection, its words turn dark, its icons pop beside it as round badges with a red dot, 167 ms apart; the camera whips along the page to keep each in view | 1100 + 600 per phrase + 167 per icon after the first on the last phrase |
| `pile(items)` | The page accelerates up and cuts; windows (`{ sheet: { title, url, color, rows } }`, up to 2) rise in; the first card (`{ card: { icon, title, text, tag } }`) pops forward and its text types, the next two fan out behind it, the rest (up to 10 in all) fly in from every side 100 ms apart; people (`{ person: { name, text } }`, up to 3) glide in with their cursors and a speech tag types; what is under washes back | ≈ 3000 + 14 per character of the first card's text + 100 per card after the third; a person's line adds 80 per character over ~15 |
| `line(text)` | One statement, centred, built word by word 100 ms apart. Over the pile: it swirls and blurs away to a washed frame and the line zooms out of it. From a screen: the shot accelerates up and cuts, and the line rises and shrinks from 1.5× on white. After another line: that one slides off left | 500 + 100 per word; +450 over the pile, +580 from a screen, +500 after another line, +870 with a `\|` phrase break |
| `line(text, { keep: n })` | Keeps the last line's first n words (the same words) and swaps the rest: the line glides to its new centre and the new words join | 800 + 100 per new word |
| `line(text, { big: true })` | The closing thought's first 1–3 words, huge, sliding in from the right and drifting left. The next `line(…, { keep })` cuts it to the normal size | 500 + 133 per word |
| `orbit(hub, chips, question)` | The last line flies at the camera and blurs; the diagram lands: a hub (`{ icon, label }`) in thin rings, chips (`{ icon, label }`, up to 6) popping 183 ms apart and turning slowly on their orbits, the question (1–2 lines, the second replaces the first) building under it 250 ms a word | 1 line: 1850 + 250 per word after the first; 2 lines: 3070 + 250 per word after the first of each line |
| `meet(tagline)` | A glowing ring rises out of the floor and whites everything out; a giant "Meet" types in letter by letter, inks from sky to black and slides off; "Meet <name>" holds; it squeezes to a point and the sky opens from it; the logo badge pops, rises, and the tagline rises under it word by word | 3780 + 67 per word of the tagline |
| `scene(n, { via, on, dir })` | Screen `n` in the app window. After `meet()`: the window rises out of the clouds, tipped back, while the logo shrinks up out of its way (`via: 'rise'`). From another screen: the shot accelerates out and the new one arrives already moving the same way (`via: 'cut'`, `dir`: `'left'` or `'up'`). From a line: it zooms away and the window slides in. `on`: the backdrop, `'sky'` (default), `'wall'` (the warm wallpaper: a second chapter) or `'white'` | rise 1450; cut 1350; from a line 1500 |
| `focus(sel, { scale, via })` | Up close on a part of the screen (a card, a panel, a form, a modal, a field; not a row inside a clipped list): the camera pushes in so it fills the frame (×1.15–2.6, or `scale`), a tipped window lies flat, the part lifts with a blue shadow and a slowly turning lavender-to-blue ring, white bands fade over the frame's top and bottom. `via: 'cut'`: a cut on motion straight to the closer framing | push 1450; cut 1450 |
| `track(sel)` | In a close-up, a slow lateral move to another part at the same scale; it lifts with its ring | 1200–1900 (longer for farther) |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | A large charcoal arrow in screen space: it flies in from the lower right when hidden, otherwise travels in a straight line (ms, default 1000); a field it lands on lights its gradient ring, a button lifts; the click squashes it about its tip | `moveTo` ms + 80 (a fly-in at most 880); `click` 300 |
| `type(sel, text, ms)` | Typing into an element (a `<span>`): each character appears in the accent and settles to ink, an accent caret leads | `text.length × ms` (default 70) |
| `show(sel)` | Bring in an element that has `hidden`. A big one (a modal) pops in at full opacity from 0.9 over the screen washed white; a small one (a toast, a message, a result) grows from 0.8 off its left edge, rising, with a tick | modal 700; small 500 |
| `hide(sel)` | Take it away in one frame (a modal on Save), with its wash | 0 |
| `end(text)` | What is on stage shrinks to a point (a screen first zooms out, blurring), the sky irises open from the centre, the logo pops and `text` (default "This is *<name>.*") rises under it as the logo makes room; the accent washes to white. Hold `wait(2200)` or more after it | ≈ 2200 from a line; +550 from a screen |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand: `tick`, `pop`, `swish`, `chime`. The engine cues its own ticks; add one only where a moment has none | 0 |
| `wait(ms)` | Hold | ms |
| `hideCursor()` / `place(x, y)` | Hide the pointer (at once, as the style does after the decisive click) / put it at a stage point | 0 |

Automatic, so you don't have to: each beat leaves the last one on motion; the pointer hides when the screen
changes (it stays across a close-up's cut); the sky pushes in slowly while it is up, the window drifts, the diagram turns (nothing is ever still except a
form being filled); the canvas, the sky and the wallpaper fade softly into the frame's edges, so the video's bars
blend in.

**The real state change goes in `play()`**, right where the real app makes it: after the `tap()` that saves, hide
the modal and show the toast; after the click that changes a status, set the new text or class the way the real
component does. The engine only moves things.

**Pointer rules.** Click only what the real user clicks in this task, and only elements inside the stage (check the
click boxes in `tools.timeline`). After a `focus()`, tap what is inside the close-up. Hold ≥ 400 ms after a shot
lands before the first `tap()`. `hideCursor()` right after the decisive click.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **Calm surface, quick cuts.** An off-white canvas, one accent, soft shadows, no hard edges, no neon, no blur trails.
  Every arrival settles (expo-out, ~0.7–1 s); every leave accelerates into a hard cut, and the next shot arrives
  already moving the same way. No dissolves.
- **Words first.** Statements are one centred line, built word by word, the payoff word in the accent. They are the
  film's spine: the problem, the question, the name, the thesis.
- **Up close.** The product is never shown small for long: a push-in or a cut to a close-up, the part lifted with its
  gradient ring, white bands over the cropped edges.
- **Two places.** The sky is where the brand lives (the reveal, the tour, the sign-off); the wallpaper marks the
  second chapter. Everything else returns to the off-white canvas.
- **Hold to read.** After a line completes, hold 600–1000 ms; after the reveal and the end card, longer.
- **One of each.** One reveal, one wallpaper chapter, one thesis, one end card per film.

Never transform `#stage`, `#rx-world`, `#sk-shot`, a `.scene` or the layers yourself, and never add CSS animations
on whole screens: the engine owns the cameras. A component's own small transition (a toggle, a check, a tab
underline, its own spinner) is fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 45–70 s; the full film is about 60 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, screens and copy; change the holds, spread
  evenly. Shorter: trim holds toward the minimums below, then drop acts (4, then a workflow, then phrases in 1).
  Longer: lengthen holds a little, then add a beat (another close-up, another workflow, another highlighted phrase);
  never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): the document 200–500 ms before `marks()`; the marks 300–600; the pile 400–800;
  a line 600–1000; the diagram 300–700; the reveal 500–900; a shot 300–600 before the first beat on it; a close-up
  300–600 before a tap; a toast or result 700–1200; the end card 2200–3000.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the voice-over tells the story under the words
on screen: the statements are the headline, the voice says the plain sentence behind them.

- 7–10 captions in a 60 s film, one per beat or two, each one short spoken sentence of at most 12 words, in the
  product's terms: "Invoices start with clear terms, then scatter across tools." Never repeat the on-screen line
  verbatim, and never a claim the screen doesn't back.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 12
  words 6.6 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.
- **Silence for the statements:** `hush()` before `line()` on the problem and before `meet()`; the thesis lines run
  silent; `end()` hushes itself. The words on screen carry those moments.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included (a phrase `marks()`
   can't find, a click outside the stage, a missing scene). Check the duration against the target, and that every
   click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (12–18 times): 2 s
   into `doc()`, the end of `marks()`, 3 s into `pile()`, each line once complete, 2.5 s into `orbit()`, 1 s and
   3.5 s into `meet()`, the end of the window's rise, the end of each `focus()` and `track()`, after each `type()`,
   after each `show()`, 1 s into the wallpaper chapter, each thesis line, and the end card. It writes PNG stills
   composed the way the video will look and prints their paths. **Read every PNG** (Codex: open each with
   `view_image`).
3. **Check each still:** the document's words are the product's; every highlight sits on its phrase and its badges
   show real icons (no empty discs); the pile's cards and people are legible and true; every line is whole and
   inside the frame; the diagram's chips and question don't collide; the giant word and the lockup show the
   product's name; the logo badge shows the real logo, readable on white; the window shows the real screen (shell,
   copy, data); each close-up frames what it is about, sharp, its ring visible; typed text is whole; the pointer sits
   on what it clicks; the toast or result reads; no `REPLACE:` text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800.** A scene is the app at **1200×750**; transcribe the app as it renders in a
  1200px-wide browser (its breakpoints apply). The window shows it at 0.92 in the middle of the stage, and the
  close-ups at ×1.15–2.6.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to their
  parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a name, an
  initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo shows:
  copy the helper verbatim into the page's script and call it there. The artefact, the pile's messages and people
  and the screens use the same sample names and records.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon for a real one or leave an image out. The sky photo (`assets/sk-sky.jpg`) and the wallpaper are the engine's:
  never replace them.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. What the engine draws uses Inter
  (`--font-type`) and Poppins (`--font-diagram`).
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock, so
  `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from `new Date()`.
  CSS transitions and animations, `element.animate`, timers and `requestAnimationFrame` all run on that clock.
  No `<video>`, no `animation-timeline`, no SMIL.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, and no `filter: blur()` or big `box-shadow` blurs
  you add on large areas. The engine's layers are already budgeted.
- **Captions cover the stage's bottom 120 px** (y > 680) while they are up. Keep what a beat is about above it.

## Pitfalls (all of these bite)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them: every container that holds an icon needs
  `width`/`height` on its `svg`. Icons you pass to the engine (badges, cards, chips, the hub) are sized by the
  engine; pass 24-unit path data or a whole `<svg>`.
- **A highlight that isn't in the document.** `marks()` finds each phrase in the clauses' text, word for word: copy it
  from the clause exactly, within one clause. `tools.timeline` warns about one it can't find.
- **Clicks off the stage.** A close-up crops the screen: a button outside it has a box outside the stage. Tap what
  the close-up shows, or `track()` to it first, or tap before you push in.
- **A modal nested in the layout.** `show()` washes the screen under a modal only when the modal is a direct child of
  the `<section>`; a nested one pops over an unwashed screen.
- **Focus on a row in a clipped list.** The lift and its ring stick out of the element; inside a parent with
  `overflow: hidden` they are cut off. Focus the card or panel that holds the rows.
- **Content that isn't in the markup.** `show()` only reveals what is there with `hidden`. Write every later state
  into the scene from the start.
- **Long lines.** A statement is one line on a 1280px stage: at most ~8 words and ~40 characters (a big one, 3 words).
  Longer lines run into the frame's soft edges.
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered", an integration the repo doesn't have. The
  artefact, the highlights, the pile, the lines, the diagram and the tagline are still transcriptions: of the
  product's own words.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
