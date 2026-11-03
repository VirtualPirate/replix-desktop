---
name: create-halo-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Halo launch style: a 45–65 s launch film that cuts between a white world with soft brand-coloured rings and short near-black interludes. A question opens on black and collapses into a brand diamond that leads, wipes and punctuates the words; the old way is typed out among grey clutter; the product's real screens float in a glowing brand bezel, tilted in 3D, with captions that swap their last words, lifted rows, pull-outs and close-ups; black rollers list the pains and the features; the stage collapses into the app icon; a statement focuses out of blur; a real dialog flips as a stacked card; close-ups stand beside two-line captions; a contrast pair; a control on a carousel round a short line; a tagline on black; a logo build. Replix renders that page to video and adds the captions, voice, music and format the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page. Replix plays it, records it and adds the captions,
voice, music and format. You never record video.

This is the **Halo launch**: a launch film told in short lines of type, cut against the real product. Two worlds take
turns: a **white world** with soft brand-coloured rings, where the answers and the product live, and short
**near-black interludes** for the questions, the lists and the tagline. A brand **diamond** carries the opening:
it is the dark stage collapsed to a point, then a bullet, a wipe, a caret and a full stop. The product's real screens
float in a thick glowing bezel and are reframed again and again: tilted, lifted, pulled out, dived into, shown up
close. Every shot speeds up into a hard cut and the next arrives already moving. All of that motion is in the
skeleton's engine: you compose it from `play()` with one call per beat. You never hand-write keyframes for it.

**Two rules matter more than the motion.**
1. **Every screen is a transcription of the real UI.** Read the source for each screen before writing its markup.
   A beautifully lit invented screen is a lie, and a convincing one.
2. **Every word on screen is true.** Lines say what the product really does, in the product's own vocabulary: its
   README, package description, landing page and UI copy are the sources. No numbers, speed claims, customers,
   integrations or features the repo doesn't have. "Minutes" only if it takes minutes.

## The job

You get the path of a `job.json` (after `/create-halo-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `halo`: this skill. A demo's style never changes once it has a v1. |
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
always the 1280×800 stage. Auto zoom never applies to this style: the page moves its own camera. The video's bars
follow the world on stage (white, or near-black in the interludes). The engine cues the sound effects (a whoosh as
the world changes, a low hit as the logo lands, a click on every click); the app mixes them in.

When the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate), leave `out` unchanged, write one or two plain sentences for the user to `reply`, and
stop. For another style the reply is exactly: "This demo is a Halo launch, and its style can't change. For another
style, start a new demo and pick that style." For a render option, name the option in the Tools panel that does it.
Asking for more or less motion, other lines, another screen, a different order or dropping a beat is not a style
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
- Nobody answers questions: the run is headless. If the prompt is vague ("make a launch video"), tell the product's
  main promise: the pain it ends, what it brings together, its features, one task that proves it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths. The only files it loads are the images `tools.image` copied into `assets/` next to it (`assets/<name>`).

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Reading what the product does", "Writing the lines", "Finding the screens to feature", "Copying the UI",
  "Cutting the beats together", "Checking timing", "Checking stills"
- v2+: "Reading v2", "Adding the reports screen", "Retiming to 45s", "Checking stills"

## v1: build from the skeleton (no `previous`)

1. **Find the story.** Read the README, the package description, the landing page (a `landing/`, `marketing/`,
   `app/(marketing)` or `pages/index` route) and the app's empty states and onboarding copy. Write down, in the
   product's own words:
   - **the promise** as a question split in three: "What if" · "you could [verb]" · "the [right thing]" · and the
     doubt that closes it ("Every time?").
   - **the old way**: what piles up without the product (the files, messages, tools and chores the README or landing
     page names as the problem). These are the pain lines and the toasts round them.
   - **what it brings together**: the objects it holds ("All your *projects*" → "All in **one place**").
   - **the pains it removes** (2–3, two words each) and **its features** (4–5, one or two words each: its main
     sections or capabilities, as the nav or the landing page names them). The two rollers.
   - **the proof**: 3–4 real screens and, on them, the moments to feature: a dialog or form the user fills (and its
     next step), a list or table the product fills, a result, a control the user changes.
   - **the tagline**: the product's own, or "The way [what it does] / should be".
   The prompt narrows this; follow it.

2. **Read the source for every screen.** For each screen: its route file, the components it renders, the shared
   layout (shell, page header, empty state) and the design-system primitives. Also read anything that generates the
   strings it shows. Copy strings verbatim; do not paraphrase product copy. Read only what these screens need: no
   up-front scan of the whole codebase.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the stage, the UI token scale, two example
   scenes, a placeholder shell and the engine. Swap everything marked `REPLACE:` before writing any scene:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and "halo launch" |
   | `PRODUCT` | The app's name, its real logo (its svg, or an `<img>` of the file `tools.image` copied) as `mark`, and `markDark`: the logo as the app shows it on a dark background (its dark-mode logo), or `null` when `mark` already reads on near-black |
   | `NAV`, `TOPBAR` | The real sidebar and topbar, transcribed: same sections, order and labels; delete controls the app lacks |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias them. `--brand` tints everything the engine draws: the accent words, the diamond, the rings, the bezel, the glow, the pill. A very dark or very light brand is held to a readable lightness automatically |
   | `ICONS` | Path data from the icon set the app actually uses. `pain()` toasts name their icon by its key here |
   | Google Fonts `<link>` | The app's font families (the UI), plus Inter for the engine's type. Set `--font-display` to the brand's display face instead only if it has one |

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per featured screen, inside
   `<div class="rx-layer" id="rx-world">`. A scene is the app as it renders in a **1200×750 browser viewport**, with
   its shell; the engine frames it in the bezel. Reuse the skeleton's classes (`.app`, `.topbar`, `.sidebar`, `.main`,
   `.page`, `.pagehead`, `.card`, `.btn`, `.chip`, `.input`, `.stat`) when they match the real components; add CSS
   only for components the skeleton lacks, derived from their real classes. Give an `id` to every element `play()`
   touches. **Put every later state in the markup from the start**: a popup, a row that gets added, a step's next
   screen are already there (with `hidden` where they appear later) for `show()`, `card()`, `flip()`, `side()` and
   `orbit()` to use. A list whose new row drops in gets `data-stagger` on the rows' parent. Fill screens with
   consistent sample data (see [Conventions](#conventions)).

5. **Write `play()`**: the beats in order (see [The film](#the-film) and [Engine API](#engine-api)), timed to the
   target (see [Length](#length)), with a few voice lines (see [Captions](#captions)).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: tokens, screens, sample data, lines and beats were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: tokens, scenes, sample data, lines and the other beats. A new
   feature uses the same kind of beat as its neighbours.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## The film

A question, the old way, the promise, the features, the close. One short line is on screen at a time; a beat lasts
1–4 s; the product walk has no line for 5–9 s at a stretch. Each act's share of the length:

| Act | Share | On screen | Calls |
|---|---|---|---|
| 1 Hook | 12 % | "What if" on black collapses into the diamond; "◆ You could [verb]"; "The [right thing] ◆"; one punch word on black | `open()`, `lead()`, `caret()`, `punch()` |
| 2 Pain | 7 % | "*No more* [artefact]" typed huge, then small among grey clutter; "And [second pain]." | `pain()`, `pain()` |
| 3 Promise | 21 % | A real screen, "All your *[objects]*"; a piece lifts; "All in **one place**"; one panel pulled out and clicked; on black "Forget [pains]" over the glowing screen; "All [features]"; the stage becomes the app icon | `screen()`, `lift()`, `caption()`, `pull()`, `tap()`, `show()`, `forget()`, `list()`, `icon()` |
| 4 Features | 44 % | "Get the [answers] *you need*"; a real dialog as a stacked card, typed into, flipped to its next step; a close-up beside "Add the\n[X]" → "**[X]**\n*you want*"; a screen with "[Verb] in *[time]*" / "Not [longer]"; the camera dives into a table, a row lifts, close-up and back | `title()`, `card()`, `type()`, `flip()`, `side()`, `show()`, `side()`, `screen()`, `contrast()`, `pan()`, `lift()`, `focus()`, `focus()` |
| 5 Close | 16 % | "Your **[process]**" over a big ring with a real control on a carousel; a click turns it, "**control**"; on black "The way [category] / should be ◆"; the logo builds; hold | `orbit()`, `tap()`, `turn()`, `tagline()`, `logo()`, `wait(1800)` |

Drop or merge to fit: a 45 s cut keeps 1 (without `punch`), 2 (one `pain`), 3 (screen, caption, `list`, `icon`),
4 (`title`, `card` or `side`, one screen with `contrast` and `pan`), 5. Never drop `open`, `title`, `tagline` or
`logo`. Keep the beat lengths and the holds; never slow the motion down to fill time, add a beat instead (another
lifted piece, another feature screen, another side caption). `open` → `lead` → `caret` run without cuts (the diamond
carries them); so do `list` → `icon`, `card` → `flip`, and `orbit` → `turn`: keep each pair in that order.

**Copy.** Fragments, not sentences: 1–5 words a line, ~30 characters at most, one line always (a `side()` caption
is two short lines). Mark up each line:
- `*word*` the accent (the brand colour): the 1–2 value words of the line, never more.
- `**word**` the accent in italic: an ownership word in a caption over the product (`**one place**`, `**control**`),
  and the repeated word that opens a `side()` swap (`**Clients**`).
- `~word~` the pale rejected word (rarely: `contrast()` draws its own).
- plain: ink.
Write in the product's vocabulary and in sentence case; lines are not title case unless the product's name is.

## Engine API

Available inside `play()`. Each beat clears what the last one left unless it builds on it, so `play()` reads as a
list of beats. Every call awaits its own beat; add `wait(ms)` for the holds. A selector is looked up in what is on
stage first: what `pull()` or `lift()` copied out, the close-up, the card, the carousel's front copy, then the scene
on screen, then every scene. "Cut" in the costs below is 420 ms: the shot on stage speeding up into a hard cut,
paid by a call that starts a new shot while something is on stage.

| Call | Beat | Time it takes |
|---|---|---|
| `open(text)` | On black, outlined squares turn; the first word zooms out of blur, the rest join; then the whole dark stage spins and collapses into the brand diamond on white. Always the first beat | max(1530, 1120 + 150 × (words − 1)) + 967 |
| `lead(text)` | The diamond slides left as a bullet and the words stream in behind it; rings frame the edges. After a `lead()` line, the diamond first wipes it away | 120 + 67 × (words − 1) + 1100 (+1250 after a `lead()` line; + cut from another shot) |
| `caret(text)` | The diamond (wiping a `lead()` line first) drops in and writes the line as a caret, each word appearing as it passes, letter by letter; it lands as the full stop; rings ripple out of the first word | 420 + Σ over words after the first max(300, 33 × letters) + 400 (+1250 after a `lead()` line) |
| `punch(text)` | On black, one or two words at full size: letters rise out of blur one per frame and turn from white to the accent; faint rim-lit rings behind | cut + 350 + 63 × (letters − 1) |
| `pain(text, items)` | The leading `*accent*` words typed huge with a caret; the camera snaps back to show the line small among grey panels and the `items` rising round it (toasts, up to 8: `{ icon, title, text }`, `icon` an `ICONS` key or an svg); the rest typed. Called again: the words leave on a conveyor, the new line and toasts come in | first: cut + 120 × accent characters (spaces count) + 967 + 60 × other characters; again: 1100 + 33 × (old words + new words − 2) |
| `screen(n, caption)` | Screen `n` in its glowing bezel rises in from below, tilted, and keeps turning; `caption` (optional) builds word by word above it. `scene(n)` is the same without a caption | cut + 975 |
| `caption(text)` | Swap the caption, keeping the words it starts with: the old ending flicks away, the new words slide in, the line re-centres | 200 + 33 × removed words + max(690, 600 + 67 × (added − 1)) |
| `lift(sel)` | One element of the screen (a card, a row, a stat; also inside a `card()` or `side()` copy) rises 10 % with a brand rim and glow; the rest washes out. The next lift or camera move drops it | 800 |
| `pull(sel)` | One element flies out of the screen to the middle as its own glowing card (up to 2×), the screen fades behind, guide lines close in on its edges; pointer calls then find their targets in it | 1000 |
| `show(sel)` | Bring in an element that has `hidden`: a popup pops open from its base; a `data-stagger` list (or one row of it) drops its rows in | popup 520; rows 300 + 33 × (rows − 1) |
| `focus(sel, { scale })` | The camera comes up close on an element of the screen, levelling the tilt so it reads; the caption leaves. `focus()` goes back to the whole screen | 1000 |
| `pan(sel)` | The camera tilts the screen back hard and dives down it to `sel` (a table, a list), outlining it, then levels off and comes closer; the caption leaves | 2400 |
| `forget(word, items, { scene })` | On black: `word` types in at the top left and a roller of `items` (2–3 pains) turns beside it, while screen `scene` glows below, tilts back, then levels and pushes in | cut + max(1650, 75 × letters + 400 + 1100 × (items − 1)) + 1250 |
| `list(anchor, items)` | On black: `anchor` stays while `items` (4–5) roll past a brand pill, one every 0.5 s | cut + 1330 + 500 × (items − 1) |
| `icon()` | After `list()`: the dark stage collapses into the app icon (`markDark` on a dark tile) on white, which holds | 1350 |
| `title(text)` | A statement on white: the plain words slide out of blur from the left, last word first; the `*accent*` words at the end join from the right while the camera pans and pushes in; rings sweep in | cut + 100 × (plain words − 1) + 900 + (with accent words: 1155 + 67 × (accent words − 1)) |
| `card(sel)` | An element (a dialog, a form, a card) as a floating card in a brand frame with another behind it, tilted in 3D; it slides in from the right | cut + 750 |
| `flip(sel)` | The card tumbles away and `sel` (the next step) lands in its place | 1570 |
| `side(sel, text)` | Up close: the element fills the right of the stage, bleeding off it, and a two-line caption (`'Add the\nteam'`) stands to its left, its last line huge and faint behind. Called again with the same element: only the caption changes | first: cut + max(600, 367 × (lines − 1) + 67 × (words in a line − 1) + 670); again: 200 + the same caption build |
| `contrast(text, alt)` | A line whose last word has a pale rival `alt` under it; after a hold they trade places: the word rises and greys, the rival rises into the line in the accent. Over a screen it replaces the caption; on an empty stage it is a statement | 67 × (words − 1) + 700 + 900 + 433 (+200 replacing a caption; + cut on an empty stage) |
| `orbit(text, sel, { edit })` | A short line rises out of blur over a big ring that draws itself, then shrinks; three copies of a control (`sel`: a menu, a split button) pop up round it on a tilted ellipse, the front one sharp. `edit(copy, i)` changes each copy (0 is the front) | cut + 67 × (words − 1) + 400 + 300 + 1034 |
| `turn(word)` | The carousel turns one place (the next copy to the front); `word` (optional) swaps the line's last word (`'**control**'`) | 1300 |
| `tagline(text)` | On black: the words before ` / ` rise out of blur while the line settles from 2.28×; the words after it snap in and the diamond lands as the full stop; rim-lit rings rise behind | cut + 2000 |
| `logo()` | (After the tagline the black shrinks and fades.) The logo mark lands from 4.45× turning into place, slides left, and the name's letters fly in one per frame. Hold `wait(1800)` after it | (850 after the tagline) + 933 + max(567, 500 + 33 × (letters − 1)) |
| `tap(sel, ms)` / `moveTo(sel, ms)` / `click(sel)` | The pointing hand rides in from the lower right, glides in a straight line and clicks: it squeezes about its fingertip, the element dips | `moveTo` ms + 80 (default 700); `click` 350 |
| `type(sel, text, ms)` | Typing into a field (a `<span>`), the placeholder cleared, no caret | characters × ms (default 67) |
| `say(text)` / `hush()` | Caption (voice-over) on / off | 0 |
| `sfx(type)` | Cue a sound by hand: `whoosh`, `swish`, `boom`, `pop`, `chime`. The engine cues its own; add one only where a moment has none | 0 |
| `wait(ms)` | Hold (lines, rings and screens keep drifting) | ms |
| `hideCursor()` / `place(x, y)` | Hide the hand / put it at a stage point | 0 |

Automatic, so you don't have to: each beat clears what it doesn't build on; the hand hides on every cut; lines size
and centre themselves; the world (white or black) and the video's bars follow the beat; the rings each beat needs
come with it.

**The real state change goes in `play()`**, right where the real app makes it: after the `tap()` that opens
something, `show()` it; after a click that changes a value, set the class or text the real component sets. The
engine only moves things.

**Pointer rules.** Click only what the real user clicks in this flow, 2–4 times in a film, and only elements inside
the stage (check the click boxes in `tools.timeline`). Click on a `pull()`ed card, a `card()`, a `side()` close-up or
the carousel's front copy: they are flat and big. Hold ≥ 500 ms after a shot lands before the first `tap()`.

## Motion language

The engine holds the whole grammar; this is what it does, so you can compose with it, not around it.

- **Two worlds.** White for answers and product; black only for the opening question, the punch word, the rollers
  and the tagline (about a fifth of the film). The product walk never happens on black.
- **Cut on motion.** No dissolves: every shot speeds up into a hard cut and the next arrives moving the same way.
- **Nothing is ever still.** Lines drift, screens keep turning, the camera keeps pushing. A `wait()` is a hold, not
  a freeze; only the end card holds still.
- **One accent.** The brand colour is a signal: one or two words a line, the diamond, the rings, the bezel. Emphasis
  is colour (and italic for ownership words), never weight.
- **The product is reframed, not replaced.** A few screens, each tilted, lifted from, dived into and shown up close.

Never transform `#stage`, `#rx-world`, a `.scene` or the layers yourself, and never add CSS animations on whole
screens: the engine owns the camera. A component's own small transition (a toggle, a check, a tab underline) is fine
and belongs in the scene's CSS.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): 45–65 s; the full film is about 60 s.
- Empty `prompt` (only Length changed): retime `out`. Keep the beats, lines and screens; change the holds, spread
  evenly. Shorter: trim holds toward the minimums below, then drop beats in the order of [The film](#the-film).
  Longer: lengthen holds a little, then add a beat (another lift, another side caption, another feature screen);
  never slow the moves.
- Add up the costs in the [Engine API](#engine-api) table to plan; `tools.timeline` gives the real number.
- Holds (the `wait()` after a beat): a line 400–700 ms (a punch word 300–500); a screen 300–600 before its first
  beat; a lift 400–700; a pull 500–900; a title 400–700; a card 400–700; a side caption 500–900; a tagline 400–700;
  the end card 1800–2400 after `logo()`.

## Captions

`say(text)` starts a caption; it stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it. In this style the type on screen carries the film; the voice is
a light layer over the product beats only.

- 4–6 captions in a 60 s film, each one short spoken sentence of at most 10 words, in the product's terms ("Every
  transaction, categorized with a confidence score."). Never repeat the on-screen words, never a claim the screen
  doesn't back.
- Start them at `screen()`, `card()` or `side()`; `hush()` before every black beat (`forget`, `list`, `tagline`)
  and keep `open` → `punch` and `title` silent. `logo()` hushes itself.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji.
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (3 words 2.55 s, 7 words 4.35 s, 10
  words 5.7 s). It applies with Voice Off too, so the user can turn the voice on later without a new run.
  `tools.timeline` warns about every caption below it. A caption can span several beats.

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions, pointer moves and clicks with their
   boxes, sound cues, the duration) and warnings. Fix every warning, the `motion:` ones included (a copy that
   renders empty, a missing icon, an element that isn't on the screen). Check the duration against the target, and
   that every click box is the element you meant, non-zero and inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces (12–18 times): the
   end of each line's build, 1 s into `pain()`, 1 s after each `screen()`, the end of each `lift()`, `pull()`,
   `focus()` and `pan()`, after each `show()`, 2 s into `forget()`, the middle of `list()`, the end of `icon()` and
   `title()`, after `card()` and `flip()`, after each `side()`, the end of `contrast()`, after `orbit()` and `turn()`,
   the full tagline, and 1.5 s into the end card. It writes PNG stills composed the way the video will look and
   prints their paths. **Read every PNG** (Codex: open each with `view_image`).
3. **Check each still:** every line is one line, whole, with no clipped letters; the screens read as the real app
   (shell, copy, data) with nothing oversized or clipped that matters; what `lift()`, `pull()`, `card()`, `side()`
   and `orbit()` copied looks like the original (not empty, not unstyled); the hand sits on what it clicks; the
   toasts show real icons; the app icon and the end card show the real logo and the product's name; no `REPLACE:`
   text, missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800.** A scene is the app at **1200×750**; transcribe the app as it renders in a
  1200px-wide browser (its breakpoints apply). The bezel shows it at 0.8, bleeding off the bottom: put what you
  feature in its top two thirds.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to their
  parts, a count matches the list it counts, and anything the app computes (an avatar colour hashed from a name, an
  initial, a relative timestamp, a slug) is produced by the app's own helper on the exact string the demo shows:
  copy the helper verbatim into the page's script and call it there.
- **The pain toasts** are the old way the product replaces, in the README's or landing page's own terms (the files,
  messages and chores it names). Use generic channels (`mail`, `file`, `chat` icons, "Inbox", "Reminder") unless the
  repo itself names the tools; never a third-party brand the repo doesn't mention.
- **Images:** every image the real screen shows is in the scene, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import and
  icon component to its file in `repo`. Copy an image file (png, jpg, gif, webp, avif, svg) with
  `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`. An SVG the app inlines, colours with
  CSS or renders from a component is pasted inline instead, as it is. Never draw your own logo, swap in a generic
  icon or leave an image out.
- **Fonts:** the screens use the app's own fonts (find them in `next/font` imports, `@font-face`, `@fontsource`,
  Tailwind's `fontFamily`); load those families in the Google Fonts `<link>` and set `--font-sans` and `--font-mono`.
  Only a font Google Fonts doesn't have gets its nearest Google font. The engine's type uses `--font-display` (Inter,
  medium; emphasis is colour, never weight).
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock, so
  `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from `new Date()`.
  CSS transitions and animations, `element.animate`, timers and `requestAnimationFrame` all run on that clock.
  No `<video>`, no `animation-timeline`, no SMIL.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, and no `filter: blur()` or big `box-shadow` blurs
  you add on large areas. The engine's layers are already budgeted.
- **Captions cover the stage's bottom 120 px** (y > 680) while they are up. Keep a clicked element out of that band
  while a caption shows.

## Pitfalls (all of these bite)

- **Copies that lose their look.** `lift()`, `pull()`, `card()`, `flip()`, `side()` and `orbit()` copy an element out
  of its page: a style that comes from a parent selector (`.dialog-layer .panel`, `.open .menu`) is lost on the copy,
  and the timeline warns that it renders empty. Pick the element that carries its own classes, or give it one. Table
  rows are fine: they keep their table and column widths.
- **Inline `svg()` icons render huge** unless a CSS rule sizes them: every container that holds an icon needs
  `width`/`height` on its `svg`.
- **Lifting or pulling something big.** A whole page section lifts as a wall and pulls out unreadable. Lift a card,
  a row, a stat; pull a panel or a card 250–700 px wide.
- **Content that isn't in the markup.** `show()` only reveals what is there with `hidden`; `flip()` and `side()` need
  the next step's element in a scene. Write every later state into the scenes from the start.
- **Ids you copy.** After `pull()`, `card()`, `side()` and `orbit()`, selectors find the copy first, which is what you
  want for `tap()`, `type()` and `show()`; what you change in the copy isn't in the screen when the next shot shows
  it. Make the change in the scene too.
- **Too many words.** A long line shrinks to fit and stops reading as a headline. Split it into two beats.
- **A dark logo on the icon.** `icon()` puts `markDark` (or `mark`) on a near-black tile: a black logo vanishes. Set
  `markDark`.
- **Invented copy.** "10× faster", "Loved by 10,000 teams", "AI-powered" when the repo doesn't say it. The lines,
  rollers and toasts are still transcriptions: of the product's own claims.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.
