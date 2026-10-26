---
name: create-spotlight-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Spotlight video style: a 35–50 s product film built from the user's real app, told one piece of the UI at a time on a calm, empty canvas: a title on lit slats, the app's window once, then its input alone and large with the request typed into it, the app's answers building in up close, the one or two decisive buttons pressed in close-up with a bloom of light, the result counted up, a pull back to a wall of the product, a tagline and a logo. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Spotlight video**: one task in the product, end to end, told by its own UI. The camera almost never
shows the whole app. After one establishing shot of the window, it shows **one thing at a time**, large and centred
on an empty warm canvas: the input with the request being typed, a busy loader, the app's answers arriving one line
or card at a time, a single button pressed in close-up while light blooms round it. It goes back to the window only
to prove a change in context, then closes on a wall of the product's screens, a tagline and the logo. There is almost
no authored copy: the product's own words carry the story. All of the motion is in the skeleton's engine: you
compose it from `play()` with one call per beat. You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully framed invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** The UI's strings are copied verbatim from the source; the title's lines and
   the tagline say what the product really does, in its own vocabulary (its README, package description, landing
   page). No numbers, speed claims, customers, integrations or features the repo doesn't have.

## The job

You get the path of a `job.json` (after `/create-spotlight-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `spotlight`: this skill. A demo's style never changes once it has a v1. |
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
sound effects (a glint as things land, key thocks while text types, a press and a glint on each pressed button,
ticks while a number counts); the app mixes them in.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is a Spotlight video, and its style can't change. For
another style, start a new demo and pick Walkthrough, Polished walkthrough, Launch video or Neon promo." For a render option,
name the option in the Tools panel that does it. Asking for more or less motion, another screen, other copy or a
different order is not a style change: do it.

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
  one task that shows its main value, from the request to the result, and build it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Picking the task to show", "Copying the UI", "Writing the beats",
  "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the export step", "Retiming to 40s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the task.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words: what the user asks it for or puts in, what it gives back, the decisive action that commits
   the result, and its tagline if it has one. Then pick **one task, end to end**: the input the user gives (a prompt,
   a search, a form's key field, an upload), what the app does with it (its responses, steps, statuses, a preview),
   the one or two buttons that commit it (Approve, Publish, Send, Post, Pay), and the result. The prompt narrows
   this; follow it.

2. **Read the source for every screen.** For each screen of the task: its route file, the components it renders,
   the shared layout (shell, page header, empty state) and the design-system primitives. Also read anything that
   generates the strings it shows (status labels, messages, toasts). Copy strings verbatim; do not paraphrase
   product copy. Read only what these screens need: no up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, two
   example scenes, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "spotlight video" |
   | `PRODUCT` | The app's name, its host (the window's address bar shows it) and its real logo (its svg, or an `<img>` of the file `tools.image` copied) |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` lights the title and tagline slats and the bloom of a press (through `--sp-glow`) |
   | `ICONS` | Path data from the icon set the app actually uses |
   | Google Fonts `<link>` | The app's font families (the UI), plus Inter for the title, tagline and logo. Set `--font-display` to the brand's display face instead only if it has one |
   If `--brand` is near-black, grey or very dark, set `--sp-glow` to a light accent the brand really uses (or a
   light tint of `--brand`), so the slats' light reads on the warm grey.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with
   its shell; the engine draws the window round it. Reuse the skeleton's classes (`.app`, `.topbar`, `.sidebar`,
   `.main`, `.page`, `.pagehead`, `.card`, `.btn`, `.chip`, `.input`, `.stat`, `.row`) when they match the real
   components; add CSS only for components the skeleton lacks, derived from their real classes. Give an `id` to
   every element `play()` touches. **Put the whole task in the markup from the start**: what appears later (a
   reply, a status, a result card, a list row, a new table row) is already in place with the `hidden` attribute,
   and `show()` brings it in. Fill screens with consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with an optional voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, copy and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, the title, the tagline and the
   other beats. A new step uses the same kind of shot as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

One task, end to end, in the product's own words, bracketed by a title and a logo. The camera shows one thing at a
time and stays close: about 60 % of the film is a single piece of UI alone on the canvas or a panel up close, 20 %
the window cropped to prove a change, 10 % the brand cards, 10 % the wall. Beats last 1.2–6 s (about 3 s on
average); after every reveal the picture holds still for about a second so it can be read. The arc, with each
act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Title | 5 % | "Introducing" / the product's name, huge / a short line under it | `title()` |
| 2 Establish | 3 % | The app's window, once, rising in | `scene(1)` |
| 3 Ask | 8 % | The input alone, large; the request typed; send; the busy loader | `isolate()`, `type()`, `tap()`, `loader()` |
| 4 Respond | 20 % | Up close on the panel that answers: statuses swap, lines and cards build in; the pointer picks an answer | `focus(…, { into })`, `status()`, `show()`, `tap()`, `hide()` |
| 5 Review | 8 % | The window, cropped on what the app prepared (a draft, a plan, a preview) | `scene(n, { at })` or `scene(n)` (pull back), `look()` |
| 6 Commit | 4 % | The decisive button, pressed in close-up | `press()` |
| 7 Work | 18 % | What it does next: statuses and lines up close, then the change landing in the window | `focus()`, `show()`, `scene(n, { at })` |
| 8 Commit 2 | 4 % | The second decisive button, if the flow has one | `press()` |
| 9 Result | 12 % | The result card alone; its final state; a figure counting up | `isolate()`, `show()`, `count()`, `tap()` |
| 10 Scale | 8 % | Pull back to a wall of the product's screens with pointers at work | `wall()` |
| 11 Tagline | 4 % | One short line on the slats | `tagline()` |
| 12 Logo | 6 % | The logo, held still | `logo()`, `wait(3000)` |

Drop or merge acts to fit: a 25 s cut keeps 1, 2, 3, 6, 9, 11, 12. Keep the beat lengths and the holds; never slow
the motion down to fill time, add a beat instead. A product without a typed input starts act 3 on its main input
anyway (a search box, a URL field, a file drop zone, the form's first field): `isolate()` it and `type()` the value
in. A product with no busy moment skips `loader()`. Use `press()` only for the one or two irreversible actions the
whole task leads up to; every other click is a plain `tap()`.

**Copy.** There is almost none, and that is the point:
- The title: `over` is "Introducing" (or "Meet"), the big word is the product's name, `under` is 2–5 words: "by
  <maker>" when the repo names one, or what it is in its own words ("AI for your books").
- The tagline: 3–5 words, one line, the product's own tagline if it has one, else "[what it is] for [whom]"
  in its own vocabulary. No full stop.
- Everything else on screen is the product's UI copy, verbatim: the request the user types (a realistic one for
  this product, one sentence of at most 12 words), its statuses, its messages, its buttons.

## Engine API

Available inside `play()`. Each beat clears what the last one left unless it builds on it, so `play()` reads as a
list of beats. Every call awaits its own beat; add `wait(ms)` for the holds. A selector is looked up in what is on
stage first: the piece lifted out, then the scene on screen, then every scene.

| Call | Beat | Time it takes |
|---|---|---|
| `title(name, { over, under })` | The title card: `over` small, the name huge (it shrinks to fit), `under` small, on warm slats lit by the brand, drifting up. The next call sends the slats up in a cascade | 1500 |
| `scene(n, { via, at })` | Show screen `n` in its window, whole (about 93 % of the stage wide). `at`: a selector to frame instead, up close (a crop of the window, 1.25×). `via`: `'rise'` (the window rises in; the default after the title), `'dip'` (through the empty canvas; the default otherwise), `'cut'`. On the screen already showing, it pulls the camera back out to the whole window | rise 1100 (+560 after the title); dip 300 + the exit (≤ 250); pull back 1200 |
| `look(sel, { scale, ms })` | Move the camera inside the window (pan and zoom) so `sel` is in view, scrolling the app to it when it is off its fold; `scale` default: as close as now, at least 1.25 | `ms` (default 900) |
| `isolate(sel, { via, scale })` | One piece alone: it lifts out of the window to the middle of the empty canvas, large, while the window blurs away (`via: 'lift'`, the default when it is in the window on screen); `'rise'`: it rises in on the canvas. A control (≤ 64 px tall) lands 132 px tall; anything bigger about 1120 px wide | lift 633; rise 400 + the exit (≤ 250) |
| `focus(sel, { scale, into })` | Up close on a panel of the app (a feed, a chat, a form, a list): its text at reading size (about 42 px), its left edge near the frame's, its top near the top. From the window on screen, the camera zooms in; otherwise the window comes back already up close. `into`: when the loader is up, it flies into this element (a status icon, a spinner slot) as the panel appears round it | 1000 (zoom); 300 + the exit; 817 with `into` |
| `show(sel)` | Bring in an element that has `hidden`: a line of text rises out of its own mask; a block (a card, a list) fades up and its `[data-stagger]` rows fade in one by one. Up close, the camera and the app's scroller follow so it lands in view; in a lifted piece, the piece re-centres | line 460; block 420 + 150 per row; + 350 when it scrolls (+ 180 when a lifted piece re-centres) |
| `status(sel, text)` | Swap a status label: the old words leave up, the new ones rise into their place. `sel` holds only the label's text | 593 |
| `hide(sel)` | Take an element away: it fades and the space it held closes | 467 (+300 in a lifted piece) |
| `type(sel, text, ms)` | Typing into a `<span>`, fast and slowing at the end, with a caret that keeps blinking | `text.length × ms` (ms default 22) |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The pointer glides to the element on a slight arc, turning toward where it goes, and clicks: it squashes, the element presses in. Hidden, it swoops in from off the bottom right | `moveTo` ms + 80 (default 700); `click` 300 |
| `loader()` | The busy beat: seven dots build in the middle of the empty canvas and keep turning. Follow it with `focus(…, { into })` | 1000 + the exit (≤ 250) |
| `press(sel)` | Cut to one button alone, large; the pointer sweeps in and presses it; its face washes out, the brand's light blooms round it, it smears away. The canvas is empty after it | 1660 |
| `count(sel, text, { step })` | Count the first number in `sel` to the one in `text`, a step every `step` ms (117), at most 18 steps. It runs alongside what follows | 0 |
| `wall(items, { hero })` | Pull back from the piece on screen (or `hero`, a selector lifted from the window) to a wall: copies of these screens (scene numbers) or elements (selectors) round it, up to 6, with pointers at work in three of them | 2100 |
| `tagline(text)` | The closing line on slats that unfold from below, the brand's light coming up on their edges | ≤ 1717 |
| `logo()` | The slats roll up off the end card; the logo slides into place. Hold `wait(3000)` after it | 1250 |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand: `glint`, `chime`, `press`, `whoosh`, `swish`, `pop`, `sparkle`, `ting`. The engine cues its own; add one only where a moment has none (a `chime` on a real success) | 0 |
| `wait(ms)` | Hold | ms |
| `hideCursor()` / `place(x, y)` | Hide the pointer / put it at a stage point | 0 |

Automatic, so you don't have to: each beat clears the title, the lifted piece, the loader or the wall it doesn't
build on; the pointer hides when its shot leaves; the window blurs away behind a lifted piece and comes back
sharpening; the canvas's colour fills the video's bars.

**The real state change goes in `play()`**, right where the real app makes it: after the `tap()` that sends,
clear the input the way the app does and add the user's message (as hidden markup you `show()`, or by setting
it); after a `press()`, show the new state on the next screen (the "Posted" badge, the row added). Set classes and
text from `play()` as the real component does; the engine only moves things.

**Pointer rules.** Click only what the real user clicks in this task, and only elements inside the stage (check
the click boxes in `tools.timeline`). Hold ≥ 500 ms after a shot lands before the first `moveTo`. A `press()`
brings its own pointer; don't `tap()` the same button.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **One light, warm, empty stage.** Every product shot sits on the flat canvas. Only the brand cards and the bloom
  of a press carry the brand's light.
- **Isolate, don't show.** One establishing shot of the window, then one thing at a time. Go back to the window
  for 3–6 s only to prove an action in context, then return to a close-up.
- **Readable text is always about 42 px.** `focus()` picks its zoom from the panel's text size; `isolate()` sizes the
  piece. Text in a whole-window shot is texture, never the thing to read.
- **Arrivals decelerate, exits are faster and accelerate.** Lines rise out of masks; blocks fade up; pieces leave
  upward, blurring. No 3D, no motion blur: depth is the blur of what is behind.
- **Hold to read.** After every reveal, hold about a second (`wait(900–1300)`); during a hold only the loader, a
  caret, a counter or the pointer moves.
- **The press is the climax.** At most two per film, for the irreversible actions.

Never transform `#stage`, `#rx-world`, a `.scene` or the layers yourself, and never add CSS animations on whole
screens: the engine owns the camera. A component's own small transition (a toggle, a check, a tab underline, its
own spinner) is fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 35–50 s; a short task can be 25–30 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, screens and copy; change the holds, spread
  evenly. Shorter: trim holds toward the minimums below, then drop acts (10, then 5, then 7, then 4's extra steps).
  Longer: lengthen holds a little, then add a beat (another response up close, another proof in the window); never
  slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): the title 800–1000 ms; the window 500–900 ms before the next beat; a line or
  card that was shown 900–1300 ms (1500 for a long one); the loader 400–700 ms; a lifted piece 600–1000 ms before
  its click; the wall 1400–2000 ms; the tagline 800–1000 ms; the logo 3000 ms.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the UI tells the story and the captions are an
optional **voice-over** above it: the plain sentence behind an act, never the words on screen.

- 3–6 captions in a 40 s film, one per act at most, each one short spoken sentence of at most 10 words, in the
  product's terms: "Ask for what you need in plain words." Never repeat the on-screen text, never a claim the
  screen doesn't back.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 10
  words 5.7 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.
- No caption over the title, the tagline or the logo: start the first at the window or the ask, `hush()` before
  `tagline()`.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included. Check the duration
   against the target, and that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (10–16 times): 1 s
   into the title, 0.8 s after `scene()`, the end of each `isolate()`, the end of the typing, 0.5 s into the loader,
   1 s after each `focus()`, after each `show()` of a block, 0.9 s into each `press()`, 1 s after each `scene(n, { at })`,
   the counter's end, 1.5 s into the wall, the full tagline, and 2 s into the logo. It writes PNG stills composed
   the way the video will look and prints their paths. **Read every PNG** (Codex: open each with `view_image`).
3. **Check each still:** the lifted piece is whole, centred and readable (not a huge empty card, not cut off); the
   panel up close shows the line being read at reading size and nothing important cut at the right; what `show()`
   brought in is in view, above the captions' band; the pressed button is one button with its own label; the
   screens read as the real app (shell, copy, data); the pointer sits on what it clicks; the title's name and the
   tagline are whole on one line; the end card shows the real logo; no `REPLACE:` text, missing fonts, icons,
   images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800**, the flat canvas (`--sp-canvas`). A scene is the app at **1200×750** inside a
  36 px window bar; transcribe the app as it renders in a 1200px-wide browser (its breakpoints apply). Content
  below the app's fold scrolls in its real scroller (`.main`): `show()`, `look()` and `scene(n, { at })` scroll it.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to
  their parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a
  name, an initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo
  shows: copy the helper verbatim into the page's script and call it there. A figure `count()` ends on is the true
  value after the task.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon or leave an image out.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. The title, tagline and logo use
  `--font-display` (Inter, weight 500).
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock, so
  `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from `new Date()`.
  CSS transitions and animations, `element.animate`, timers and `requestAnimationFrame` all run on that clock.
  No `<video>`, no `animation-timeline`, no SMIL.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, and no `filter: blur()` or big `box-shadow` blurs
  you add on large areas. The engine's layers are already budgeted.
- **Captions cover the stage's bottom 120 px** (y > 680) while they are up. Keep what a beat is about above it.

## Pitfalls (all of these bite)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them: every container that holds an icon needs
  `width`/`height` on its `svg`.
- **Isolating the wrong size.** A whole page section lands small and unreadable, a lone icon lands blurry. Isolate
  an input, a card, a message, a row, a stat group: something 150–800 px wide. A button you mean to press goes to
  `press()`, not `isolate()`.
- **Styles that depend on an ancestor.** `isolate()`, `press()` and `wall()` copy the element out of its page: a
  style that comes from a parent selector (`.feed .msg`) is lost on the copy. Give the elements you lift their own
  classes.
- **A `focus()` on the wrong box.** Focus the panel that holds the content (the feed, the chat column, the form),
  not the whole page and not one line: the zoom comes from its text size, the framing from its left edge.
- **Content that isn't in the markup.** `show()` only reveals what is there with `hidden`. Write every later state
  into the scene from the start.
- **`status()` on an element with children** replaces them. Put the label's text in its own `<span>`.
- **Ids you clone.** After `isolate()` selectors find the copy first, which is what you want for `type()` and
  `tap()`; what you change in the copy isn't in the window when it comes back. Make the change in the scene too
  if the window shows it later.
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered" when the repo doesn't say it. The title,
  the tagline and the request are still transcriptions: of the product's own claims and of a request it really
  handles.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
