---
name: create-aurora-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Aurora teaser style: a 20–35 s dark SaaS teaser on a night sky in the brand's hue, lit by one beam of light. The product's mark spins in over a rising planet; the camera cranes down as its real screen rises out of the horizon as a glass window under a two-line title, copies of real UI floating beside it; the window pulls back into a depth shot, backlit, with dim copies of the product's panels around it and its name rising out of a slot, where a real click changes the page; hard cuts on motion to an announcement in a ring of orbiting glass bubbles, a question typed into a glass bubble and the product's answer written in, and six feature cards that bend into a turning ring; a star-shaped iris closes on the ring, turns white and flies into the logo over a rising horizon. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Aurora teaser**: not a walkthrough of a flow, but a short launch teaser on a night sky. One beam of light
from the top lights every shot; the product's real screens are glass windows lit by it. It opens on the logo over a
rising planet and the camera cranes down as the first screen rises out of the horizon under a two-line title. The
window pulls back into a depth shot, where one real click changes the page. Then three hard cuts on motion, each a
different device: an announcement in a ring of orbiting glass bubbles, a question and the product's answer, a ring of
feature cards. A star-shaped iris closes on the last shot, turns white and becomes the logo. All of that motion is in
the skeleton's engine: you compose it from `play()` with one call per beat. You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully lit invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** The UI's strings are copied verbatim from the source. The words the engine draws
   (the title, the announcement, the question and its answer, the feature cards, the tagline) say what the product
   really does, in its own vocabulary (README, package description, landing page, the app's own copy). No numbers,
   speed claims, customers, integrations or features the repo doesn't have.

## The job

You get the path of a `job.json` (after `/create-aurora-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `aurora`: this skill. A demo's style never changes once it has a v1. |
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
sound effects (high, quiet glassy sounds: a swish on every hard cut, a ting as the title's orb lands, a blip as a
chip or a line of the answer appears, a snap when a page switches, typing under the question, a hiss building into
the iris and a hit with a shimmer as the logo lands); the app mixes them in.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is an Aurora teaser, and its style can't change. For
another style, start a new demo and pick that style." For a render option, name the option in the Tools panel that
does it. Asking for more or less motion, another screen, other words, a different order or dropping a beat is not a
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
- Nobody answers questions: the run is headless. If the prompt is vague ("make a teaser"), tell the product's main
  promise with its 2–3 most important real screens and build it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Finding the screens to feature", "Copying the UI", "Writing the words",
  "Cutting the beats together", "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the reports screen", "Retiming to 30s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the story.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words:
   - **the promise as a title pair**: a bold "what" of 1–3 words over a light "which" of 2–4 words ("Smart control /
     Customized dashboard"): what the first screen gives the user.
   - **the screens**: the main screen (it rises first), and 1–2 more for the depth shot, with the one real click
     that leads from one to the next. Pick screens whose top half says the most: the risen window shows only the
     top two thirds of the screen.
   - **the announcement**: a bold word and a short line for the orbit ("New / Updates", "Every / Integration"), and
     4–6 icons of what the product connects or does.
   - **the question and the answer**: the question a real user asks the product, in their words, and what the
     product gives back, in 2–3 short paragraphs. If the product has an assistant, a search or a command bar, use
     its real exchange; otherwise the question is the user's need and the answer is what the product really does
     about it, in its own copy.
   - **six features** for the ring: an icon, a 1–3 word title and one short line each (the sidebar and the landing
     page's feature list are the sources). Fewer are repeated round the ring.
   - **the tagline**: the product's own tagline or call to action, for the end card.
   The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen: its route file, the components it renders, the shared
   layout (shell, page header, empty state) and the design-system primitives. Also read anything that generates the
   strings it shows. Copy strings verbatim; do not paraphrase product copy. Read only what these screens need: no
   up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, two
   example scenes, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "aurora teaser" |
   | `PRODUCT` | The app's name, its real logo (its svg, or an `<img>` of the file `tools.image` copied) and its `tagline` |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` sets the hue of the whole night sky: the beam, the planet, the glass, the star |
   | `ICONS` | Path data from the icon set the app actually uses (24-unit stroke paths: the engine draws them in the orbit's bubbles and on the feature cards too) |
   | Google Fonts `<link>` | The app's font families (the UI), plus Inter (300–800) for what the engine draws: keep both |
   If `--brand` is near-black, grey or very light, the engine falls back to a steel blue; set `--au-sky` to a
   saturated colour the product really uses instead, if it has one.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with its
   shell, in the app's own theme (light or dark); the engine frames it in a glass window. Reuse the skeleton's classes
   (`.app`, `.topbar`, `.sidebar`, `.main`, `.page`, `.pagehead`, `.card`, `.btn`, `.chip`, `.input`, `.stat`) when they
   match the real components; add CSS only for components the skeleton lacks, derived from their real classes. Give an
   `id` to every element `play()` touches. Mark what builds in when the screen arrives:
   - `data-in` on its 3–6 main blocks (cards, panels, rows), in reading order: they rise in, 133 ms apart. They are
     also the dim panels around the window in the depth shot.
   - `data-pop` on pills and badges, `data-count` on a number that counts up (its own element, the number its whole
     text: "1,284", "92%", "$4,210"), `data-grow` on chart bars (they grow from their base).
   - `hidden` on what appears later (a result, a toast, a drawer), which `show()` brings in.
   Fill screens with consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with a voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, words and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, words and the other beats. A new
   beat uses the same kind of call as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A teaser in five acts, each act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Ignite | 3 % | The logo on the grid; the beam opens; the planet's rim rises into the frame | `brand()` |
| 2 Promise | 17 % | The camera cranes down: the main screen rises out of the horizon under the title pair; copies of real UI float in beside it | `scene(n, { title, float })`, `wait()` |
| 3 Focus | 20 % | The window pulls back into the depth shot, backlit, the product's other panels dim around it, its name rising out of a slot; one real click changes the page | `focus()`, `tap()`, `swap()` or `show()` |
| 4 Proof | 42 % | Three hard cuts, a different device each: the announcement in an orbit, the question and the answer, the six features bending into a turning ring | `orbit()`, `ask()`, `ring()` |
| 5 Close | 18 % | The iris closes on the ring and becomes the logo; the name, the tagline, the horizon rising; hold | `logo()`, `wait(2000)` |

Keep the order of acts 1, 2, 3 and 5: their transitions are continuous (the logo sinks as the window rises, the
window pulls back into the depth shot, the iris closes on what is on stage). Act 4's three devices can go in any
order, each once; `ring()` is best last, since the iris was made for it. Drop or merge to fit: a 20 s cut keeps one
screen in the depth shot and two devices of act 4; a 35 s cut adds a second click and swap; a 45–60 s cut adds a
second depth shot (`focus(n)` cuts straight in) after a device. Keep the beat lengths and the holds; never slow the
motion to fill time, add a beat instead.

**The words the engine draws.** Short and true:
- The title pair: a bold "what" of 1–3 words, a light "which" of 2–4 words. Title case, no verbs, no punctuation.
- The announcement: one bold word (≤ 8 letters) and 1–2 words under it.
- The question: as the user would ask it, at most ~45 characters. The answer: 2–3 paragraphs of at most ~25 words,
  the first the most important (it is the brightest), in the product's words.
- Feature cards: a 1–3 word title and a line of at most ~8 words.
- The tagline: the product's own, at most ~5 words.

## Engine API

Available inside `play()`. Each beat clears what the last one left unless it builds on it, so `play()` reads as a
list of beats. Every call awaits its own beat; add `wait(ms)` for the holds. A selector is looked up in the screen in
the window first, then every screen, then the engine's own graphics. The times below are the call's own; a hard cut
first lets the shot on stage accelerate out (the exit: opener 330 ms, risen window 300, depth shot 280, orbit 260,
chat 780, ring 300).

| Call | Beat | Time it takes |
|---|---|---|
| `brand()` | The opener: on the grid in the dark the beam opens, the planet's rim rises in at the bottom, the product's mark spins in beside its name and the lockup settles back | 480 |
| `scene(n, { title, float })` | The camera cranes down: the grid and the planet swing up, the logo sinks, screen `n` rises out of the horizon as a glass window (its top two thirds in the frame) and its blocks build in. `title`: `['Bold what', 'Light which']`, over it: an orb between two lines of light, the bold line fading up with a band of light crossing it, the light line whitening left to right. `float`: up to 3 selectors of real UI copied onto glass beside the window: small ones (chips, pills, buttons, ≤ 240 px wide) rise in on the left, one wide one (a card) on the right. `via: 'cut'` is a hard cut to the same framing. With a window up, `scene(n)` swaps instead | 1450; `via: 'cut'` 600 |
| `focus(n, { panels })` | The depth shot: from the risen window the title sinks behind it, the floats fly out, the window pulls back to the middle (650 px wide), backlit; dim copies of panels fill the cells around it (`panels`: up to 7 selectors or scene numbers; by default the other screens' `data-in` blocks) and the product's name rises out of a slot behind it. From anything else it cuts straight in. Screen `n` cross-fades in if it isn't the one in the window. The camera keeps drifting back, faster and faster, until the next cut | 1220 from the risen window; 700 cutting in |
| `swap(n)` | Screen `n` replaces the one in the window: the nav highlight and the page cross-fade, then its blocks rise in | 633 |
| `show(sel)` | An element with `hidden` rises in like a block; its numbers count up | 400 |
| `type(sel, text, ms)` | Typing into a field of the screen, a character every `ms` (76), a caret blinking hard | `text.length × ms` + 133 |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The pointer glides to the element and clicks: a ring of light opens under it, the element presses in | `moveTo` ms + 80 (default 650); `click` 350 |
| `orbit(head, sub, icons)` | Hard cut, the camera already pulling out of a glass disc: `head` (one bold word) over `sub`; two rings of glass bubbles with `icons` (4–6 `ICONS` entries or `<svg>`/image strings; the first 2 on the inner ring) fly in from outside the frame and turn opposite ways, slow, then fast into the next cut | 900 |
| `ask(question, answer, { who, agent })` | Hard cut onto `question` already two thirds typed into a glass bubble, `who` (default "You") asking; the camera pulls back and pans up; three dots, the product's avatar (`agent`, default `PRODUCT.name`), then a glass card with `answer` (1–3 paragraphs) written in one after another, the first brightest, blueprint lines growing along the panels | 2140 + 27 × characters of the question |
| `ring(cards)` | Hard cut, three glass cards already rising: the middle one's orb pops and its words come in, the two behind light up; the row bends into a ring of six cards that turns while the camera rises and rolls. `cards`: up to 6 `{ icon, title, text }` (the first is in front) | 2850 |
| `logo()` | The end: a star-shaped iris closes on what is on stage, spinning, washing violet to white; the white star flies into the logo's place and becomes the real mark; the name fades in as it passes, a band of light crossing it; `PRODUCT.tagline` rises and whitens; the horizon rises; everything keeps drifting. It hushes the caption. Hold `wait(2000)` after it | 2600 |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type, ms)` | Cue a sound by hand, `ms` from now: `swish`, `ting`, `blip`, `snap`, `typing`, `sparkle`, `impact`. The engine cues its own; add one only where a moment has none | 0 |
| `wait(ms)` | Hold (every shot keeps drifting) | ms |
| `hideCursor()` / `place(x, y)` | Hide the pointer / put it at a stage point | 0 |

Automatic, so you don't have to: the sky changes with the act (the grid and the planet at the open, the backlight in
the depth shot, the beam focusing at each cut, an indigo wash creeping in before the iris, the horizon at the end);
each shot accelerates out into its cut; the risen window's foot fades into the night so a caption reads over a light
app; the video's bars take the night's colour.

**The real state change goes in `play()`**, right where the real app makes it: after the `tap()` that opens a row,
set the class or text the real component sets (a drawer opens, a tab is selected), then `swap()` to the next screen
if the click navigates. Set classes and text from `play()` as the real component does; the engine only moves things.

**Pointer rules.** Click only what the real user clicks, at most 1–2 times in a film, and only in the depth shot
(the window is still there and whole). The window is small there (0.53 scale): click a row, a tab or a button, not a
tiny icon, and check the click boxes in `tools.timeline`. Hold ≥ 400 ms after `focus()` before the first `tap()`.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **One light.** A beam from the top in every shot; glass is lit from above (a bright top rim), depth is brightness
  (the far things dim, never blurred), the halo replaces the shadow.
- **Never still.** Every hold drifts: the dolly out, the rings turning, the dust falling through the beam. Only the
  end card's lockup slows to a drift.
- **Cuts on motion.** Each shot accelerates out and the next one opens already moving (the orbit pulling out, the
  question half typed, the cards half risen). Only the opener, the rise, the pull-back and the iris are continuous.
- **The sparkle is the motif.** It is in the title's orb, the product's avatar in the chat, and it is the iris that
  becomes the logo.
- **Words are a pair.** Bold "what" over a light "which", whitening left to right; the voice says the sentence.

Never transform `#stage`, `#rx-world`, a `.scene` or the layers yourself, and never add CSS animations on whole
screens: the engine owns the cameras. A component's own small transition (a toggle, a check, a tab underline, its own
spinner) is fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 20–35 s; the full film with one click in the depth shot is about 25 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, screens and words; change the holds, spread
  evenly. Shorter: trim holds toward the minimums below, then drop the second click, then one device of act 4 (keep
  `ring()`). Longer: lengthen holds a little, then add a beat (a click and a swap, a second `focus(n)` after a
  device, the third device); never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): the risen window 1200–1800 ms (the title is read here); the depth shot 400–600
  before the first tap and 800–1200 after a swap; the orbit 700–1100; the answer 900–1500 (it is still being written
  for 1.4 s); the ring none (the iris follows straight away); the end card 2000 after `logo()`.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the captions are the **voice-over**: the words on
screen are the label, the voice says the sentence behind it.

- One caption per act or device (4–6 in a 25 s film), each one short spoken sentence of at most 9 words, in the
  product's terms: "Every account, connected and kept in sync." Never repeat the on-screen words verbatim, never a
  claim the screen doesn't back.
- Start the first one with the risen window, right after `scene()`; none over the opener. `logo()` hushes itself:
  no caption over the iris or the end card.
- A caption can span a cut, but start a new one about 0.3 s after a cut rather than just before it.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 9 words
  5.25 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included. Check the duration
   against the target, and that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (12–16 times): 0.4 s
   into `brand()`, 1.4 s after `scene()` starts and at the end of its hold, 1.2 s into `focus()`, 0.3 s after each
   click and 0.7 s after each `swap()`, 1 s into `orbit()`, 2.5 s into `ask()` and at the end of its hold, 1 s and
   2.5 s into `ring()`, and 0.8 s, 1.6 s and 3 s into `logo()`. It writes PNG stills composed the way the video will
   look and prints their paths. **Read every PNG** (Codex: open each with `view_image`).
3. **Check each still:** the risen window shows the real screen with what matters in its top two thirds; the title
   pair is whole on one line each; the floats are real UI, readable, not slivers; in the depth shot the window reads
   as the real app and the panels around it are dim but recognisable; the cursor sits on what it clicks; the orbit's
   words fit the disc; the question and the answer are whole inside their glass; the feature cards' words fit;
   the end card shows the real logo, name and tagline; no `REPLACE:` text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800**, a night sky. A scene is the app at **1200×750**; transcribe the app as it renders
  in a 1200px-wide browser (its breakpoints apply). Risen, the window is 1090 px wide with its top at y 342, so only
  the screen's top ~490 px are in the frame; in the depth shot it is 650 px wide in the middle.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to their
  parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a name, an
  initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo shows:
  copy the helper verbatim into the page's script and call it there. The question, the answer and the feature cards
  use the same names and records as the screens.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon for a real one or leave an image out.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. What the engine draws uses `--font-display`
  (Inter).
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
  `width`/`height` on its `svg`. Icons you pass to the engine (the orbit's bubbles, the feature cards) are sized by
  the engine; pass 24-unit path data or a whole `<svg>`.
- **What matters below the fold of the risen window.** It shows the top ~490 px of the screen; the rest fades into
  the night. Put the screen's point in its top half, or show it in the depth shot.
- **Styles that depend on an ancestor.** `float` and the depth shot's panels copy elements out of their page: a style
  that comes from a parent selector (`.list .row`) is lost on the copy. Give the elements you lift their own
  classes. Copy whole cards and panels (300–700 px wide), not full-width tables (they land as slivers).
- **A screen with no `data-in` blocks** arrives all at once and leaves the depth shot's cells empty: mark its 3–6
  main blocks.
- **`data-count` on a container.** It replaces the element's whole text; put it on the element that holds only the
  number.
- **Content that isn't in the markup.** `show()` only reveals what is there with `hidden`. Write every later state
  into the scene from the start.
- **Ids you copy.** Floats and ghost panels are copies without ids: selectors still find the originals in the scenes.
- **Long words.** The title pair, the orbit's words, the question and the card titles sit in fixed places; the engine
  shrinks a line that is too long, and a shrunk line reads small. Keep to the lengths in [The film](#the-film).
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered", a feature or an integration the repo
  doesn't have. The title, the announcement, the answer, the cards and the tagline are still transcriptions: of the
  product's own words.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
