---
name: create-neon-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Neon promo style: a 30–50 s dark product promo built from the user's real app, in the motion-design language of a SaaS launch reel: one huge word then the same thought set small, the promise typed into a glowing input, the logo turning into the app's own window, the real screens as neon-rimmed windows in 3D swapped through an echo stack, white interludes with a metric pill, a glass orb and a word wheel, a collage and a fast deck of screens, closing weight morphs and an orbit logo sting. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Neon promo**: not a walkthrough of a flow, but a fast promo reel of the product on a black stage lit
from below. Type comes in pairs: one word so big it fills the frame ("Invoices"), then the thought set small and
centred ("Invoices, *synced*"). The product's promise types itself into a glowing input; the logo lands and becomes
the logo of the app's own window; the real screens float in 3D with a neon rim of travelling violet and amber
light, the camera pushing to their details and swapping them through a stack of rim echoes. Two hard cuts to white
break the dark: a metric pill in ripple rings, a glass orb with a row of verbs, a wheel of features. More screens
float as a collage and flash past as a deck; two adjectives morph from thin to black; the logo lands in orbit rings
and the end card goes completely still. All of that motion is in the skeleton's engine: you compose it from `play()`
with one call per beat. You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully lit invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** Headlines say what the product really does, in the product's own vocabulary:
   its README, package description, landing page and UI copy are the sources. No numbers, speed claims, customers,
   integrations or features the repo doesn't have. `count()` takes only a number the product really has.

## The job

You get the path of a `job.json` (after `/create-neon-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `neon`: this skill. A demo's style never changes once it has a v1. |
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
sound effects (a hit on each hard cut to and from white, a build into the first one, typing, whooshes, the shimmer of
the orbit); the app mixes them in.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is a Neon promo, and its style can't change. For another
style, start a new demo and pick Walkthrough, Polished walkthrough, Launch video or Spotlight." For a render option,
name the option in the Tools panel that does it. Asking for more or less motion, other headlines, another screen,
no white interludes or a different order is not a style change: do it.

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
- Nobody answers questions: the run is headless. If the prompt is vague ("make a promo"), tell the product's main
  promise with its 3–4 most important real screens and build it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Finding the screens to feature", "Copying the UI", "Writing the headlines",
  "Cutting the beats together", "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the reports screen", "Retiming to 40s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the story.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words: what it is (its category), what it does for whom, its promise in one short sentence, its
   tagline if it has one, 3–5 verbs of what a user does with it, and 6–15 of its real features or sections (the
   sidebar and the landing page's feature list are the sources). Then pick **3–5 real screens** that show it, and on
   them the details worth a closer look. The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen: its route file, the components it renders, the shared
   layout (shell, page header, empty state) and the design-system primitives. Also read anything that generates the
   strings it shows. Copy strings verbatim; do not paraphrase product copy. Read only what these screens need: no
   up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, an
   example scene, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "neon promo" |
   | `PRODUCT` | The app's name and its real logo (its svg, or an `<img>` of the file `tools.image` copied) |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks. Keep `data-logo` on the element that shows the logo (move it to the sidebar's logo if that is where the app has it) |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` tints `--neon`, which lights the whole look: the rims, the accent words, the glow, the cursor |
   | `ICONS` | Path data from the icon set the app actually uses |
   | Google Fonts `<link>` | The app's font families (the UI), plus Poppins (500, 600, 700) and Roboto (`wght@100..900`) for the headlines: keep both |
   If `--brand` is near-black, grey or very light, set it anyway (the screens need it) and set `--neon` to a
   saturated mid-tone of the brand (or keep the skeleton's violet) so the rims and accents still glow.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per featured screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with its
   shell, in the app's own theme (light or dark). Reuse the skeleton's classes (`.app`, `.topbar`, `.sidebar`, `.main`,
   `.page`, `.pagehead`, `.card`, `.btn`, `.chip`, `.input`, `.stat`) when they match the real components; add CSS
   only for components the skeleton lacks, derived from their real classes. Give an `id` to every element `play()`
   touches: click targets, details the camera looks at, items for the collage. Mark 3–6 of a screen's blocks
   (cards, stat tiles, table rows) `data-in`: they rise in, one after another, when the screen arrives. Fill screens
   with consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with an optional voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, headlines and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, headlines and the other beats. A
   new screen uses the same kind of entrance as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A neon promo is a run of short beats (1–2 s each, the window tours 3–4 s) butted together, each landing while the
last one is still leaving at speed. The arc, with each act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Hook | 8 % | One word huge, then the thought small; a line too big for the frame, then its caption | `big()`, `line()`, `big(…, { via: 'zoom' })`, `line(…, { out: 'left' })` |
| 2 Promise + reveal | 16 % | The promise types into the input and the cursor sends it; the logo; the first screen grows around its logo | `prompt()`, `brand()`, `scene(n, { via: 'logo' })`, `look()` |
| 3 White beat | 6 % | "[Verb] your *[audience]*", then a real number in a ripple pill | `light()`, `big(…, { via: 'rise' })`, `line()`, `count()`, `dark()` |
| 4 Tour | 37 % | A category word passing at speed; 2–4 screens in neon windows: details, a click, swaps; a claim; a collage of more UI; a deck of screens with a caption | `big(…, { via: 'echo' })`, `scene()`, `look()`, `tap()`/`type()`, `swap()`, `line(…, { out: 'squeeze' })`, `collage()`, `deck()`, `line(…, { at: 'top' })` |
| 5 White beat | 12 % | The name on a glass orb, a row of verbs around it, the wheel of features | `light()`, `orb()`, `verbs()`, `wheel()` |
| 6 Close | 21 % | "[Verb] your *[audience]*"; two adjectives morph thin → black; the logo sting and a still end card | `dark()`, `line()`, `big(…, { via: 'morph' })` ×2, `logo()`, `wait(2600)` |

Drop or merge to fit: a 30 s cut keeps 1 (one pair), 2, 4 (two screens, one swap, the deck or the collage), 6, and
one white beat. A 50 s cut adds a screen and the second white beat. Keep the beat lengths; never slow the motion to
fill time, add a beat instead. `count()` only with a real number (a count of templates, steps, integrations the app
really has, or the product's own stated figure); otherwise leave it out. No screens in a white beat.

**Copy.** Fragments, not sentences, in the product's words:
- `big()`: 1 word (a verb, the category, an adjective), 2 words for `'echo'` and up to 4 for `'zoom'`.
- `line()`: 2–6 words, the first word repeating the `big()` before it ("Invoices" → "Invoices, *synced*").
- Mark one accent per line with `*word*` (or `*two words*`): the last content word, never the verb.
- `prompt()`: the product's promise as a short sentence, at most ~40 characters ("Create an invoice, post it to QuickBooks").
- `verbs()`: 3–5 verbs of what the user does, the middle or most important one accented.
- `wheel()`: 6–15 of the product's real features or sections, 1–3 words each.
- `big(…, { via: 'morph' })`: two adjectives the product earns ("Simple", "Accurate").

## Engine API

Available inside `play()`. Each beat clears what the last one left (the line flies off, the window whips away, the
cut lands at peak speed) unless it builds on it, so `play()` reads as a list of beats. Every call awaits its own beat;
add `wait(ms)` for the holds. A selector is looked up in what is on stage first: copies in the collage or deck, then
the window, then every screen. The times below are the call's own; the exit of what was on stage (0–560 ms) comes
first.

| Call | Beat | Time it takes |
|---|---|---|
| `big(text, { via })` | One huge word. `via`: `'slide'` (default: in from the right under a soft wipe, the floor light sweeping; leaves left, blurring), `'zoom'` (a line bigger than the frame pulling back), `'rise'` (letters rise, the word settles from close up and turns to the accent; the white beats' opener), `'echo'` (passes right to left at speed between two ghost copies), `'morph'` (Roboto, thin then black; the close's adjectives) | slide 900, zoom 1000, echo 820, morph 720, rise max(700, 400 + 67 × letters) |
| `line(text, { at, out })` | The thought, small and centred; words settle in sharpening, the accent arrives lavender and turns. `at: 'top'` makes it a caption over the window or deck on stage. `out`: how it leaves: `'shrink'` (default), `'left'`, `'squeeze'` (gaps close, words run off) | 700 |
| `prompt(text)` | The neon input: the caret flies in, the rim draws itself, the text types in close up, the camera pulls back to the field and the cursor clicks its search button | 2755 + 33 × (characters − 6) |
| `brand()` | The logo, mid-film: the mark spins in, the name sweeps from violet to white, its ghost behind. Follow with `scene(n, { via: 'logo' })` | max(1300, 860 + 133 × letters) |
| `scene(n, { via, pose })` | Screen `n` as a neon window in 3D. `via`: `'swing'` (default, in like a door), `'rise'` (the camera pulls out of it and tilts), `'logo'` (after `brand()`: the window grows around its `data-logo`), `'cut'`. `pose`: `'tilt'` (lying back, default) or `'front'`. With a window already up it swaps instead | 800 (+ 220 for `'logo'`) |
| `look(sel)` / `look(null)` | The camera moves to a detail of the window (it fills about half the frame), or back to the whole window. The first move pushes, later ones pan | 1500 first, 1100 after; 967 back |
| `swap(n)` | To screen `n` through the echo stack: the camera pulls back, the tilt flips, rim copies fan out behind, the window flies past the camera and `n` moves up | 1350 |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The 3D cursor glides to the element and clicks: it presses down, the element presses in | `moveTo` ms + 80 (default 650); `click` 350 |
| `type(sel, text, ms)` | Typing into a field of the window, a character every `ms` (default 100), the newest glowing | ms per character |
| `light()` / `dark()` | Hard cut to a white interlude / back to the dark, with a hit (and a build into the first) | the exit only |
| `count(text)` | White beat: the metric in a lavender pill, rings rippling out; the first number counts up from 1 (`'10x faster'`, `'40 templates'`) | 1400 |
| `orb(text)` | White beat: the glass orb drops in, its core swirls, `text` (the name, 1–2 words) sits on it in white | 1500 |
| `verbs(text)` | The verbs in a row across the orb; the `*accent*` one lifted white onto it | 1500 |
| `wheel(list)` | The wheel of features rolls up, the centred one big and violet | 2010 |
| `collage(items, words)` | Up to 5 pieces of real UI (scene numbers, or selectors of cards and panels 300–700 px wide), the first big in the middle, floating in 3D with two ghost words behind; the camera swings in | 1700 |
| `deck(screens)` | 3–6 screens (scene numbers) rise one after another, faster and faster; the last stays for `line(text, { at: 'top' })` | 1930 |
| `logo()` | The end: the name thin → black, imploding; the mark lands in orbit rings with glass bubbles that spiral into it; the name sweeps in beside it; the card goes still. `wait(2600)` after it | 3800 |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand: `swish`, `whoosh`, `pop`, `key`, `count`, `sparkle`, `impact`, `riser`. The engine cues its own; add one only where a moment has none | 0 |
| `wait(ms)` | Hold (the drift keeps everything moving) | ms |
| `hideCursor()` | Hide the cursor | 0 |

Automatic, so you don't have to: a beat clears what it doesn't build on; the floor light changes with the act
(warm under the hook, a pool under the windows, violet in the close); lines size themselves and shrink to fit;
the stage's edges fade into the video's black bars.

**Pointer rules.** Click only what the real user clicks, at most 2–3 times in a film, and only elements fully
inside the stage: the window lies back, so its top edge is smaller and further away; check the click boxes in
`tools.timeline`. After `look()`, click only what is in frame. Hold ≥ 500 ms after `scene()` before the first
`tap()`. The real state change a click makes goes in `play()` right after it (a class, a text), as the real
component does it.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **Big word, then the sentence.** Pair every `big()` with a `line()` that starts with the same word.
- **Nothing settles until the end card.** Words drift, windows keep turning, the light keeps moving. Then the end
  card is the opposite: dead still for its last 2.6 s.
- **Cuts land at peak speed.** Whatever is on stage accelerates out and is cut mid-move; the next beat arrives
  already moving. Dark ↔ white is always a hard cut, on a hit.
- **Type is flat, UI is 3D and lit.** Headlines never tilt; windows never sit flat.
- **Echoes join screens.** Back-to-back `swap()`s read as one move through a stack: 2–3 in a row, 1 s apart.

Never transform `#stage`, `#rx-world`, a `.scene` or the layers yourself, and never add CSS animations on whole
screens: the engine owns the camera. A component's own small transition (a toggle, a check, a tab underline) is
fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 35–50 s; a single-screen product can be 30 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, headlines and screens; change the waits,
  spread evenly. Shorter: trim holds toward the minimums below, then drop a white beat, the collage, a swap. Longer:
  lengthen holds a little, then add a beat (a screen, a swap, a `look()`); never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): a `big()` 0–300 ms, a `line()` 300–600 ms, a window 500–900 ms before its first
  look or click and 300–500 ms after a look, the deck caption 600–900 ms, the end card 2600 ms after `logo()`.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the captions are the **voice-over**: the type
on screen is the headline, the voice says the plain sentence behind it.

- One line per act or two (4–7 in a 40 s film), each one short spoken sentence of at most 10 words, in the
  product's terms: "Every invoice, posted straight to QuickBooks." Never repeat the on-screen words verbatim, and
  never a claim the screen doesn't back.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 10
  words 5.7 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.
- **No captions in a white beat**: the default caption is white text. `hush()` before `light()`, `say()` again after
  `dark()`. No caption over the end card: `hush()` before `logo()`. Start the first one at the first window.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included. Check the duration
   against the target, and that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (12–16 times): the
   end of each `big()` and `line()`, the input after its pull-back, 0.6 s into `brand()`, 0.9 s after each `scene()`,
   the end of each `look()`, 0.3 s after each click and each `swap()`, 1 s into `count()`, `orb()` and `verbs()`,
   the middle of `wheel()`, 1.5 s into `collage()`, the deck caption, and 2 s after `logo()`. It writes PNG stills
   composed the way the video will look and prints their paths. **Read every PNG** (Codex: open each with
   `view_image`).
3. **Check each still:** every line is one line, whole and centred, with no clipped letters; the windows read as the
   real app (shell, copy, data), the rim lit; the camera's detail is the one you meant; the cursor sits on the
   element it clicks; collage pieces are readable, not slivers; the deck caption sits above the screen; the end card
   shows the real logo and name; no `REPLACE:` text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800**, black (`--night`), white in the interludes. A scene is the app at **1200×750**, shown
  tilted, so it never needs to fit the stage exactly; transcribe the app as it renders in a 1200px-wide browser (its
  breakpoints apply). Content below 750 px is cut off: put what you feature above it.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to
  their parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a
  name, an initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo
  shows: copy the helper verbatim into the page's script and call it there.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon or leave an image out.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. Headlines are Poppins; the closing morphs are
  Roboto. Emphasis is colour, never weight.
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
- **No `data-logo`.** `scene(n, { via: 'logo' })` grows the window around the element marked `data-logo`; without one
  it grows from the middle and the match is lost.
- **A screen in a white beat.** `scene()` after `light()` warns: windows belong to the dark. Call `dark()` first.
- **A click target off the stage.** The tilt and `look()` move things; check the click boxes in `tools.timeline`.
- **Slivers in the collage.** A whole table or a full-width bar lands as a thin strip: pick cards, panels, stat
  groups, list items 300–700 px wide, or a whole scene by its number.
- **Ids you clone.** `collage()` and `deck()` copy elements without their ids: selectors still find the originals in
  the scenes.
- **Too many words.** A 7-word `line()` shrinks and stops reading as a headline. Split it into `big()` + `line()`.
- **Invented copy.** "10x faster", "Loved by 10,000 teams", "AI-powered" when the repo doesn't say it. The headline
  is still a transcription: of the product's own claims.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
