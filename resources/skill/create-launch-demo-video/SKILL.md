---
name: create-launch-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Launch video style: a 20–40 s product launch ad built from the user's real app, in the motion-design language of a SaaS launch film: kinetic headlines that build word by word, the real screens floating in 3D, one UI element pulled out as a glowing hero card, a progress-to-done moment with confetti, the call to action turning into the brand star, a tagline and a logo end card. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Launch video**: not a walkthrough of a flow, but a short promo film of the product, the kind a company
posts on launch day. One centred line of type at a time tells the story in 1–4 word beats ("Turn *commits*" →
"*Weekly briefs*" → "Every repo {mark} *Automatically*"), cut together with the product's real screens tilted in 3D,
a real element lifted out of a screen, a completion moment, the real call to action, a tagline and the logo. Nothing
is ever still: every line drifts, every screen keeps turning, every cut lands at speed. All of that motion is in the
skeleton's engine: you compose it from `play()` with one call per beat. You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully lit invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** Headlines say what the product really does, in the product's own vocabulary:
   its README, package description, landing page and UI copy are the sources. No numbers, speed claims, customers,
   integrations or features the repo doesn't have. "Instantly" only if it is instant; "100/100" only on a process the
   product really runs to completion.

## The job

You get the path of a `job.json` (after `/create-launch-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `launch`: this skill. A demo's style never changes once it has a v1. |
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
sound effects (a swish as a hero word lands, the chime on success, the sparkle); the app mixes them in.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is a Launch video, and its style can't change. For another
style, start a new demo and pick Walkthrough or Polished walkthrough." For a render option, name the option in the
Tools panel that does it. Asking for more or less motion, other headlines, another screen or a different order is
not a style change: do it.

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
- Nobody answers questions: the run is headless. If the prompt is vague ("make a launch video"), tell the product's
  main promise with its one core flow and build it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Finding the screens to feature", "Copying the UI", "Writing the headlines",
  "Cutting the beats together", "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the pricing screen", "Retiming to 30s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the story.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words: what it takes in, what it gives back, who it is for, the one action that does it, and its
   tagline if it has one. Then pick **one core flow** that shows that value, and from it **3–5 real screens** and,
   on them, the moments to feature: the action a user takes, the result it produces, one feature worth naming, and
   the call to action. The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen: its route file, the components it renders, the shared
   layout (shell, page header, empty state) and the design-system primitives. Also read anything that generates the
   strings it shows. Copy strings verbatim; do not paraphrase product copy. Read only what these screens need: no
   up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, an
   example scene, a placeholder shell, the props and the engine. Swap everything marked `REPLACE:` before writing
   any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "launch video" |
   | `PRODUCT` | The app's name, its domain (the end card types it out) and its real logo (its svg, or an `<img>` of the file `tools.image` copied) |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` drives the whole launch look: the accent gradients, the glow, the rim light, the background tint |
   | `ICONS` | Path data from the icon set the app actually uses |
   | Google Fonts `<link>` | The app's font families (the UI), plus Inter Tight for the headlines. Set `--font-display` to the brand's display face instead only if it has one |
   | `#props` | Objects a headline can hold (see [Props](#props)) |
   If `--brand` is very light, near-grey or very dark, set it anyway (the screens need it) and add a `--brand`-like
   mid-tone only to the launch tokens (`--g-acc`, `--g-deep`, `--glow`) so the headlines stay readable on the light
   background.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per featured screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with its
   shell. Reuse the skeleton's classes (`.app`, `.topbar`, `.sidebar`, `.main`, `.page`, `.pagehead`, `.card`, `.btn`,
   `.chip`, `.input`, `.stat`) when they match the real components; add CSS only for components the skeleton lacks,
   derived from their real classes. Give an `id` to every element `play()` touches: click targets, the element you
   pull out, the call to action. Fill screens with consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with an optional voice-over (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, headlines and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, headlines and the other beats. A
   new screen uses the same kind of entrance and pose as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A launch film is a sentence told in fragments, cut against proof. One centred line of 1–4 words is on screen at
a time, a new event lands every ~0.4 s, beats last ~1–2 s, and type alternates with UI in blocks. The arc, with
each act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Hook | 15 % | "[Verb] [input]" → "[Output]" → "[Scope] {prop} [Speed]" | `words()` ×3, zoom-through between them |
| 2 Ease | 10 % | The one action in the real UI, then "Just [verb] and _[verb]_" | `scene()`, `tap()`, `words(…, { via: 'rise', gap: 150 })` |
| 3 Breadth | 10 % | Real screens around the line, then a list "A. B. C" and an umbrella claim | `tunnel()`, `words()` with `gap: 330`, `words(…, { via: 'front' })` |
| 4 Proof | 12 % | A process the product runs, counting to done | `progress()`, `success()` |
| 5 Result | 15 % | The real output in the UI; the pointer picks one; it lifts out | `row()` or `scene()`, `moveTo()`/`click()`, `isolate()` |
| 6 Feature | 8 % | The picked item multiplies around a 2-word feature claim | `scatter()` |
| 7 Action | 12 % | The real call to action, clicked | `scene()`, `isolate()`, `pan()`, `cta()` |
| 8 Tagline | 8 % | Three verbs, the brand star riding at the end | `sparkle()`, `tagline()` |
| 9 Brand | 10 % | Logo, domain typed out, a drifting hold | `logo()`, `wait(2600)` |

Drop or merge acts to fit: a 20 s cut keeps 1, 2 or 3, 4 or 5, 7, 8, 9. A 45 s cut repeats 5 and 6 with another
screen. Keep the beat length and the event spacing; never slow the motion down to fill time, add a beat instead.
Acts 4 and 6 are optional: use progress only when the product really runs a process with an end (an import, an
analysis, a build, a sync), and scatter only when the item really comes in variants (languages, formats, sizes,
team members).

**Copy.** Fragments, not sentences. At most 4 words per line (the tagline 3–5), at most ~26 characters, one line
always. Mark up each line with the colour grammar:
- `*word*` accent (the brand gradient): the value words: the verb, the output, the speed or breadth word.
- `**word**` deep accent: an imperative's first word, or a whole claim ("**One brief for the week**").
- `~word~` dark ink: the plain word beside accents ("and", the last word of the tagline).
- `_word_` grey: the trailing filler word ("go").
- plain: ink (the anchor noun).
- `{id}`: a prop (below) between the words.
About two words in three are accented; never a line without one. Title Case only for a claim or the real CTA label.
Lists use periods inside ("*Repos.* *Branches.* *People.*"). The tagline is three verbs, the first two with periods
and accented, the last in ink ("*Connect.* *Schedule.* ~Read~"), or the product's own tagline if it has one.

## Props

`{id}` in a line puts a copy of the element `#id` from `<div id="props">` between the words; it pops in with a
spring tilt. The skeleton ships `{mark}`: the product's logo in an `.rx-glass` tile. Add your own when a real object
says it better: the file type the product takes, an integration's logo the app really shows, an app icon. Make
each from a real image (`tools.image`) or an inline SVG from the repo, inside an `.rx-glass` tile (92 px) or styled
like one. The engine's own classes and ids all start with `rx-`: don't reuse that prefix. One prop per line at most, and at most two in the film.

## Engine API

Available inside `play()`. Each beat clears what the last one left (the line recedes, the screen whips away)
unless it builds on it, so `play()` reads as a list of beats. Every call awaits its own beat; add `wait(ms)` for
the holds. A selector is looked up in what is on stage first: the pulled-out hero, then the scene, then the line.

| Call | Beat | Time it takes |
|---|---|---|
| `words(text, { via, gap })` | A new line. `via`: `'zoom'` (zoom-through: the old line rushes away, the new one arrives from close up with blur; the default after a line), `'rise'` (words pop up from below; the default first line and after UI), `'whip'` (sideways at speed), `'front'` (arrives from in front of the camera, words spreading; for a claim). Words land one by one, `gap` ms apart (default 300; 100–170 inside a phrase, 330 for a list); the line slides to stay centred. A one-word line gets a swish. | old line's exit (240–370) + (words − 1) × gap + 420 |
| `more(text, { gap, demote })` | Add words to the line on screen. `demote: true` turns the earlier accents to ink (the newest keyword is the blue one) | (words − 1) × gap + 420 |
| `scene(n, { via, pose })` | Show screen `n` as a window in 3D. `via`: `'swing'` (a door swinging in, default), `'rise'`, `'pull'` (from close up), `'cut'`. `pose`: `'right'` (default), `'left'`, `'down'` (lying back), `'flat'`. It keeps settling and turning slowly while later calls run | 900 (+300 when another screen was up) |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The glove glides to the element (popping in close by when hidden) and clicks: the glove squeezes, the element presses | `moveTo` ms + 80 (default 650); `click` 360 |
| `type(sel, text, ms)` | Character-by-character typing with a caret into a `<span>` | ms per character (default 45) |
| `isolate(sel, { scale })` | Pull one element out of the screen: the camera pushes into it, cuts, and it lands in the middle as a hero card (white, brand border, glow); the app falls away | 1120 |
| `pan(sel, { ms })` | Inside the hero, sweep so `sel` comes to the centre (a wide row reveals its button) | ms (default 1100) |
| `row(sels)` | Copies of these elements (cards, tiles, list items) as hero cards in a row that slides through, edges fading | 1410 |
| `scatter(sel, text, { count, edit })` | Copies of the hero (or `sel`) fly out around a new line and drift; `edit(copy, i)` changes each copy to a real variant (another language, another member). `count` 2–6, default 4 | 250 + the line |
| `tunnel(screens, { device })` | Copies of these screens (scene numbers or selectors) line the four walls of a corridor around the line on screen; the camera rolls and pulls back. Lines that follow stay inside it. `device: 'phone'` frames them as phones (a mobile app only) | 900 |
| `progress(text, { ms })` | A bar sweeps in and fills while its counter counts up to `text` (`'100/100'`, `'98%'`, `'1,240 files'`): the first number counts | ms + 250 (default 2150) |
| `success(word)` | The bar collapses into a check that draws itself, `word` rises above it, confetti falls, a chime | 1500 (+240 after `progress`) |
| `cta(sel, { ms })` | The glove clicks the call to action; it turns to the brand gradient and swells | ms + 80 + 160 + 400 (default ~1340) |
| `sparkle()` | The brand star collapses onto the call to action from frame-filling size, spins, and the screen wipes away | 1300 |
| `tagline(text, { gap })` | The closing line: words land one by one under a slow colour wave; the star flies in on an arc with a trail and rides at the end as a caret | old line's exit + 800 (with a star) + (words − 1) × gap + 500 (gap default 560) |
| `logo()` | The end card: the line leaves at speed, the star becomes the logo, the name slides in, the domain types out below; the card keeps drifting | ~1100 + 55 ms per character of the domain |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand: `swish`, `whoosh`, `pop`, `press`, `chime`, `sparkle`, `ting`. The engine already cues its own; add one only where a moment has none | 0 |
| `wait(ms)` | Hold (the drift keeps everything moving) | ms |
| `hideCursor()` | Hide the glove | 0 |

Automatic, so you don't have to: a beat clears the screen, line, hero, graphics and star it doesn't build on;
the glove hides when its screen leaves; lines size themselves (1 word 124 px, 2 words 86, 3–4 words 58–66) and
shrink to fit 80 % of the width; the stage's colour fills the video's bars.

**Pointer rules.** Click only what the real user clicks in this flow, at most 3–4 times in a film, and only
elements fully inside the stage: a tilted window puts its far corner off screen, so pick the pose that brings the
target in (`'left'` for a target on the left, `'right'` for one on the right, `'flat'` when unsure) and check
the click boxes in `tools.timeline`. Hold ≥ 500 ms after `scene()` before the first `moveTo`. The real state
change a click makes goes in `play()` right after it (a class, a text), as the real component does it.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **Nothing is ever still.** Lines drift smaller, screens keep turning, the end card keeps shrinking. A `wait()`
  is a hold, not a freeze.
- **Arrivals decelerate, exits accelerate, cuts land at peak speed.** The old line rushes away and is gone on the
  frame the new one arrives, already moving.
- **Type is flat, UI is 3D.** Headlines are always frontal; screens are always tilted, with a rim of brand light and
  haze on their far side.
- **Morph, don't cut.** The bar becomes the check, the call to action becomes the star, the star becomes the logo.
  Order the beats so these hand-offs happen: `progress` → `success`; `cta` → `sparkle` → `tagline` → `logo`.
- **One focus.** One line, one hero, one screen. Never stack a line over a busy screen: the engine clears it.

Never transform `#stage`, `#world`, a `.scene` or the layers yourself, and never add CSS animations on whole
screens: the engine owns the camera. A component's own small transition (a toggle, a check, a tab underline) is
fine and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 25–35 s; a single-feature product can be 20 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, headlines and screens; change the waits and
  gaps, spread evenly. Shorter: trim holds toward the minimums below, then drop the optional acts (6, then 4, then 3).
  Longer: lengthen holds a little, then add a beat (another screen with `scene()` + `isolate()`, another list word);
  never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): a line 400–700 ms (a one-word line ≥ 450, a 4-word line ≥ 700); a screen
  500–900 ms before its click and 300–500 ms after; a hero 600–1000 ms; the logo end card 2.4–3 s after `logo()`.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the captions are the **voice-over**: the type
on screen is the headline, the voice says the plain sentence behind it.

- One line per act or two (4–7 in a 30 s film), each one short spoken sentence of at most 10 words, in the
  product's terms: "Connect a repository and pick its branch." Never repeat the on-screen words verbatim, and never
  a claim the screen doesn't back.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 10
  words 5.7 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.
- No caption over the end card: `hush()` before `logo()`. Start the first one at the first screen or the second
  line, not on frame one.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included. Check the duration
   against the target, and that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (10–16 times): the
   end of each line's build, 0.5 s after each `scene()`, 0.3 s after each click, the middle of `isolate`'s landing,
   the tunnel, the progress bar near its end, 0.8 s into `success`, 0.5 s into `sparkle`, the full tagline, and
   2 s into the end card. It writes PNG stills composed the way the video will look and prints their paths.
   **Read every PNG** (Codex: open each with `view_image`).
3. **Check each still:** every line is one line, whole and centred, with no clipped letters; the screens read as
   the real app (shell, copy, data) with nothing oversized or clipped that matters; the glove sits on the element
   it clicks; the hero card shows its element whole and readable; the counter ends exactly on its text; the
   tagline's star sits after the last word; the end card shows the real logo and the right domain; no `REPLACE:`
   text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800**, one flat colour (`--bg`, a 3 % brand tint of white). A scene is the app at
  **1200×750**, shown tilted and scaled, so it never needs to fit the stage exactly; transcribe the app as it
  renders in a 1200px-wide browser (its breakpoints apply). Content below 750 px is cut off: put what you
  feature above it.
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
  Only a font Google Fonts doesn't have gets its nearest Google font. Headlines use `--font-display` (Inter Tight,
  regular weight; emphasis is colour, never weight).
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock, so
  `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from `new Date()`.
  CSS transitions and animations, `element.animate`, timers and `requestAnimationFrame` all run on that clock.
  No `<video>`, no `animation-timeline`, no SMIL.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, and no `filter: blur()` or big `box-shadow` blurs
  you add on large areas. The engine's layers are already budgeted.
- **Captions cover the stage's bottom 120 px** (y > 680) while they are up. The engine keeps the type centred; keep
  a clicked element out of that band while a caption shows.

## Pitfalls (all of these bite)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them: every container that holds an icon needs
  `width`/`height` on its `svg`.
- **Isolating a big element.** A whole page section lands small and unreadable. Isolate a card, a row, a stat
  group, a form field, a toolbar: something 150–700 px wide.
- **A click target off the stage.** The tilt pushes the window's far side out of frame. Check the click boxes;
  change the pose.
- **Ids you clone.** `row()`, `scatter()`, `tunnel()` and `isolate()` copy elements: after `isolate()`, selectors
  find the copy in the hero first, which is what you want for `cta()` and `pan()`.
- **Too many words.** A 5-word line shrinks to fit and stops reading as a headline. Split it into two beats.
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered" when the repo doesn't say it. The headline
  is still a transcription: of the product's own claims.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
