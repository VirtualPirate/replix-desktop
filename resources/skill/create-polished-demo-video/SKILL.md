---
name: create-polished-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page in the Polished walkthrough style: a flow in the user's web app, transcribed screen by screen from the real source, played step by step in a browser window on a branded backdrop, with a kinetic title and outro, designed scene transitions, spotlights, callouts and animated values. Replix renders that page to video and adds the captions, voice, music, format and zoom the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page of a user flow in the app in `repo`. Replix plays
it, records it and adds the captions, voice, music, format and zoom. You never record video.

This is the **Polished walkthrough**: the same job as a plain walkthrough (the real flow, step by step, one caption
per step, the pointer doing the clicks), made with more craft. The app floats on a backdrop in the brand's
colour, in a browser window by default (or the frame the user picked, see [Frame](#frame)); the video opens on a title sequence (real logo and name, a headline that builds word by word) and
closes on an outro; screens change with designed transitions; each step's subject is emphasised (spotlight, callout,
lift); numbers count up. All of that motion is already in the skeleton's engine: you compose it from `play()`
with a few calls. You never hand-write keyframes for it.

**The one rule that matters: every screen is a transcription of the real UI, not an impression of it.**
A demo that invents layout, copy, or components is worse than no demo — it teaches viewers a product that
doesn't exist. Read the source for each screen before writing any markup for it, and read only what the flow
needs: no up-front scan of the whole codebase. Motion changes how real screens are framed, revealed and
connected. It never adds layout, components, copy, features, metrics, customers or prices that the code
doesn't have, and it never makes the UI hard to read or hides what the pointer clicks.

## The job

You get the path of a `job.json` (after `/create-polished-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `polished`: this skill. A demo's style never changes once it has a v1. |
| `prompt` | What to show (v1) or what to change (v2+). `""` means only the Length and/or the Frame changed: retime (see [Length](#length)) and/or swap the frame (see [Frame](#frame)). |
| `history` | This demo's earlier prompts, oldest first (at most 5). Context only: `previous` already does all of them. |
| `images` | Pictures the user attached to this prompt as reference (absolute paths, often none). See below. |
| `previous` | The latest version's `index.html`. Absent for v1. Read-only. |
| `out` | The file you write. It already holds the skeleton (v1) or a copy of `previous` (v2+). |
| `reply` | Where you answer a prompt the page can't do (see below). Write it only then. |
| `length` | Target length in seconds, or `null` for Auto. |
| `options`, `changed` | The user's options and which of them changed. All are applied by the app at render time except `options.frame`, which you apply: see [Frame](#frame). |
| `repo` | The user's project. Read-only. |
| `progress` | The progress file. Write to it only through `tools.progress`. |
| `tools` | Shell commands: `progress`, `timeline`, `frames`, `image`. Run each exactly as given and append your arguments. |

**Reference images.** Read every file in `images` before you plan: the prompt says what they are for (a screen to
start from, a moment to recreate, a brand, colours or a look to match). They add to the source and never replace
it: screens are still transcribed from `repo`. They can't go in the page (`tools.image` copies only from `repo`), so carry
over what you see in them instead.

Voice, music, caption style, format (16:9, 9:16, 1:1), frame rate and auto zoom are applied by the app at render time.
Never build them into the page: no audio, no caption drawing or styling, no zoom on clicks, no re-layout for a
portrait format. The page is always the 1280×800 stage. The frame the app floats in (`options.frame`) is the one
option that is part of the page: see [Frame](#frame).

When the prompt asks only for something the page must not do (another style, a frame other than `options.frame`, or one of these render
options: voice, music, captions, format, frame rate, auto zoom), leave `out` unchanged, write one or two plain sentences
for the user to `reply`, and stop. For another style the reply is exactly: "This demo is a Polished walkthrough, and its
style can't change. For another style, start a new demo and pick that style."
For a render option, name the option in the Tools panel that does it; for a frame other than `options.frame`, Tools › Video › Frame. A frame `changed` lists is not that: the user
picked it in Tools, so apply it as [Frame](#frame) says, even when the prompt names it too, and never answer it with a reply.
Asking for more or less motion, emphasis or a different title is not a style change: do it.

What you can do:
- Change only `out` (and its `assets/`, through `tools.image`), and write `reply` only in the case above. `tools.frames` writes stills into its own
  folder. Never touch `previous`, another `v<N>` folder, or anything in `repo` (writes there are denied).
- Your tools depend on the agent running you:
  - Read, Glob, Grep, Write and Edit (Claude Code): Bash runs only `ls`, `wc` and the `tools` commands. Everything
    else is refused (`node -e`, `cat`, `cp`, `mkdir`, `grep`, `ffmpeg`, …): read with Read, Glob and Grep; write
    with Write and Edit.
  - A shell and `apply_patch` (Codex): the shell is sandboxed (writes only in the working folder, no temp dirs, no
    network). Read with `rg`, `ls` and `sed -n`; change `out` and write `reply` with `apply_patch`, never with a
    redirect, a heredoc or a script. `tools.timeline` and `tools.frames` have Replix render outside the sandbox
    and can take minutes: run them with a 10-minute timeout.
- Nobody answers questions: the run is headless. If the prompt is vague ("show off the product"), pick the
  narrowest complete flow that ends in visible value and build it.
- The page is self-contained: inline CSS, JS and SVG, no external URL except Google Fonts. No `file://` or repo
  paths: the app re-renders the page later, maybe after the repo has moved. The only files it loads are the
  images `tools.image` copied into `assets/` next to it (`assets/<name>`), which move with it to every version.

## Frame

`options.frame` is what surrounds the app on the backdrop: `none`, `browser`, `window` or `laptop`. It is the only
option that changes the page. Missing or unknown (an older job): this style's default, `browser`. The frame sets
`#window`'s box and the size of `#viewport`, the area every scene is drawn in; the stage stays the fixed 1280×800.

| Frame | What floats on the backdrop | `#viewport` | At stage |
|---|---|---|---|
| `none` | nothing: the app fills the whole stage, edge to edge, and there is no backdrop | 1280×800 | (0, 0) |
| `browser` (skeleton default) | a rounded 1152×728 window at (64, 36) with a 44px bar: traffic lights and an address bar (`URLS`) | 1152×684 | (64, 80) |
| `window` | the same window with a 32px title bar: traffic lights, the product name centred, no address bar | 1152×696 | (64, 68) |
| `laptop` | a laptop (bezel, notch, base) centred | 1024×640 | (128, 69) |

The laptop's notch covers `#viewport` x 458–566, y 0–14 (stage 586–694, 69–83): keep text and click targets out of it.

Each frame is a file in this skill's `assets/frames/` folder, next to `assets/skeleton.html`: `none.html`,
`browser.html`, `window.html`, `laptop.html`. A file holds two blocks with the same markers as the skeleton: a CSS
block (`/* FRAME:CSS BEGIN … */` to `/* FRAME:CSS END */`, in `<style>`) and a markup block
(`<!-- FRAME:HTML BEGIN … -->` to `<!-- FRAME:HTML END -->`, first in `#window`). **Applying a frame** is: replace
each region in `out`, from its BEGIN line to its END line inclusive, with the same block from the frame file, and
set `data-frame` on `#window` to the frame's name. Do not edit inside the regions, and write no size, position,
bar or bezel for `#window` or `#viewport` anywhere else: the engine reads `#viewport`'s rect and works in every
frame. The title and outro still play on the bare backdrop in every frame but `none`, which has no backdrop: there
they play on the app's `--background` in its `--foreground`, `--muted-foreground` and `--brand` (the `none` block
sets the `--bd-*` tokens to those). The engine hides the bar or bezel with the window (`#window.bare`). Only `browser` has an address bar; the others ignore `URLS`.

- **v1.** Read `options.frame` (missing: `browser`). If it differs from the skeleton's (`data-frame` on
  `#window` in `out`), apply it **before** you transcribe any screen, and transcribe at that frame's `#viewport`
  size: a laptop screen is 1024px wide, so the app's own breakpoints apply there. The skeleton's 48px topbar and
  240px sidebar are still only a default: measure the real shell.
- **v2 and later.** If `changed` includes `frame`, or `options.frame` (missing: `browser`) differs from
  `data-frame` on `#window` in `out`, apply the new frame and fix nothing else, except what the new `#viewport`
  size forces: a screen that reflows or clips at the new size, a click target that now needs a scroll, a
  spotlight or callout that no longer fits, something under the caption zone. Keep the scenes, copy, captions,
  motion and timing. An empty `prompt` with only `frame` changed means exactly that, like the Length-only
  retime: swap, run the checks below, stop. With a `prompt` too, apply the frame first, then do the prompt.
- **A page made before frames.** No `data-frame` on `#window` in `out` means the page was made before frames and
  has the browser bar, so its frame is `browser`. To apply another frame to it, first give it the skeleton's
  structure as `browser`, the frame the skeleton ships (copy each part from `assets/skeleton.html`): its bar
  markup (`<div class="browserbar">`, first in `#window`) becomes the skeleton's markup region; its CSS from the
  `#window` rule to the `#viewport` rule (`#window.bare`, the bar, dots and address bar between them) becomes the
  skeleton's, from its first `#window` rule to `/* FRAME:CSS END */`; `.card-scene`'s `padding` becomes the
  skeleton's, `var(--card-pt) 72px var(--card-pb)`; `#window` gets `data-frame="browser"`; and every
  `$('#url').textContent = …` in the engine becomes `setUrl(…)`, with the skeleton's `setUrl` line before the
  first (only `browser` has `#url`). Then apply the frame as usual.
- **Only `options.frame` sets the frame.** A prompt that asks for a frame other than `options.frame` ("put it in a laptop") is like
  a render option: the next run applies `options.frame` again, which would undo it. If that is all the prompt
  asks, leave `out` unchanged and `reply` that the frame is picked in Tools › Video › Frame. If it asks for other
  changes too, do those and keep the frame `options.frame` says.
  A frame `changed` lists was picked in Tools: apply it as above even when the prompt names it too.

## Report progress

`<tools.progress> "<label>"` adds a step. The user watches these in the chat as the run's live checklist: the
newest is the current step, earlier ones show as done. Send the first one right after reading `job.json`, then
one each time you start something new (4–8 per run). Labels are short, plain, sentence case, without a final
period, and say what you are doing for the user: no file names, no jargon.

- v1: "Finding the screens for this flow", "Reading the invite dialog", "Copying the UI", "Writing the title
  and steps", "Adding the motion", "Checking timing", "Checking stills", "Fixing the sidebar"
- v2+: "Reading v2", "Adding the pricing page", "Retiming to 30s", "Checking stills"

## v1: build from the skeleton (no `previous`)

First apply the [frame](#frame) if `options.frame` is not the skeleton's, so every screen is transcribed at its size.

1. **Map the flow to routes.** Turn the prompt into an ordered list of real routes the user would pass
   through. Find the router first — a `routes/` directory, an `app/` tree, a `<Routes>` block, a route
   manifest — and list only paths that exist. If the flow needs an entity that must be created before a
   later screen can exist (a project before a project-scoped report), either include that screen or pick a
   scope that doesn't need it — don't skip a required step silently.

2. **Read the source for every screen.** For each route: the route file, the components it renders, the
   app's shared layout components (shell, page header, empty state), and its design-system primitives
   (`components/ui/` or wherever they live). Also read anything that *generates* strings the demo shows —
   preview helpers, derived names, backend render/template services. Copy strings verbatim; do not
   paraphrase product copy. For the title and outro, also read the README, the package description and any
   landing page copy: the headline's claim comes from there or from what the flow visibly does.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: the backdrop and window, a
   placeholder shell, a token scale, the title and outro, and the playback engine. Everything marked `REPLACE:`
   is a placeholder that must be swapped before any scene is written, because every screen inherits it:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and the flow |
   | `PRODUCT` | The app's name, the host its address bar shows, and its real logo (its svg, or an `<img>` of the file `tools.image` copied) (the title and outro lockups use them) |
   | `NAV` | The sidebar transcribed from the real nav — same sections, same order, same labels |
   | `TOPBAR` | The real topbar; delete controls the app doesn't have |
   | `:root` tokens | The app's values for the same names (`--brand`, `--background`, `--border`, …): copy them from its stylesheet, or alias (`--brand: var(--app-accent)`). Keep the names: the classes and the backdrop read them |
   | `ICONS` | Path data from the icon set the app actually uses |
   | Google Fonts `<link>` | The app's font families, if they are Google fonts; else the nearest Google font |
   | Title and outro (`data-scene="0"`, `"9"`) | See [Title and outro](#title-and-outro) |
   The backdrop (`--bd-*` tokens) derives from `--brand` and needs no change unless the brand colour is very
   light or near-grey; then set `--bd-base` to a dark tint of the brand and `--bd-glow-*` to the brand itself.
   Delete the optional CSS blocks (third-party screen) the flow doesn't use.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, in order, between
   `<div id="viewport">` and `<div id="ripple">`. Reuse the skeleton's CSS classes (`.pagehead`, `.card`,
   `.btn`, `.seg`, `.chip`, `.statusbadge`, `.stat`, `.empty`, `.input`, `.toast`) — they are shaped like the
   output of a Tailwind/shadcn-style system, so check each against the real component's classes and adjust
   rather than assume. Add new CSS only for a component the skeleton lacks, and derive it from that
   component's actual classes. The skeleton's shell (topbar over sidebar + `.main`) is one common layout: if
   the real shell differs (a full-height sidebar beside a toolbar column), rebuild it to match, but keep a
   `.main` (the scroller) holding a `.page` (the content wrapper): the default transition builds `.page`'s
   children. Something the app renders once for every page, such as its toast host, goes after the last scene
   and before `<div id="ripple">`; it hides with the window on card scenes. Mark up the motion while you
   transcribe (see [Motion markup](#motion-markup)): `data-stagger` on lists and grids, `data-count` on numbers.
   A state that appears later (an empty state after the last row goes) can start with the `hidden` attribute.

5. **Write `play()`** and `URLS`. Title → screens → outro. One caption per step (see [Captions](#captions)),
   timed to the target (see [Length](#length)), each step built from the [step recipe](#the-step-recipe).

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: chrome, tokens, sample data and motion were set already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: chrome, tokens, sample data, the title and outro, the other
   scenes, their captions and their motion. A new screen uses the same chrome, the same transition kinds and
   the same kind of emphasis as its neighbours; new sample data agrees with the old.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## Title and outro

Both are `.card-scene` sections: they play on the backdrop (in `none`, the app's `--background`), without the window, in any frame. The engine builds them
in on entry (logo pops, name wipes in, headline rises word by word, the rest fades up) and hides the pointer.

- **Title** (`data-scene="0"`): the `.lockup` (`data-mark` + `data-name`, filled from `PRODUCT`), an `h1`
  headline and an optional `p`. The headline says what this flow gets the user, in at most 8 words, with one
  `<em>` around the key phrase (it turns the accent colour): "Start a <em>demo video</em> from your code". It
  is true to the code: the outcome the flow visibly ends in, or a claim taken from the README or landing copy.
  No numbers, customers, speed or price claims the repo doesn't make. The `p` is one sentence of context, at
  most 16 words, or delete it. An optional `<div class="eyebrow">` above the `h1` names the product area.
- **Outro** (last scene): the lockup, a closing `h1` of at most 7 words (the result just shown, or the
  product's own tagline), and the `.hostpill` (`data-host`).
- Plain text in the `h1` plus at most one `<em>`: the engine splits it into words; nested markup is kept but
  `<br>` is not needed (`text-wrap: balance` sets the lines).
- No captions on the title or outro: the headline is the title. The first `say()` comes on the first app screen.

## Motion markup

Set these in the scene markup; the engine plays them when the scene comes on:

| Markup | Effect on entry |
|---|---|
| Direct children of `.page` | Rise in (12 px, fade) one after another, 50 ms apart — the default `'page'` transition |
| `data-stagger` on a list, table body or grid | Its children rise in one by one: rows, cards, tiles. A block that holds such a list builds child by child, so a heading beside the list still comes first |
| `data-count` on an element whose content is only a number's text (`<span data-count>1,204</span>`) | Counts up from 0 to exactly that text (prefix, suffix, decimals and thousands commas kept) over 1.2 s; `data-count="800"` sets the ms |
| `<em>` in a card scene's `h1` | The key phrase in the accent colour |

Count only amounts the screen shows as a figure: stat tiles, totals, counts, scores, progress. Never dates,
times, IDs, versions, prices, phone numbers, or a number inside a sentence. The text in the markup is the final
value, so it must be the sample data's true value (a total sums its rows).

## Engine API

Available inside `play()`. The engine records a timeline as `play()` runs (captions, pointer moves and
clicks with their target boxes); the app reads it for the voice, the captions and the zoom. So every caption
goes through `say`, every pointer action through these helpers, every screen change through `scene`, and
nothing below the "Playback engine" line changes except `URLS` and `play()`. `play()` just returns at the end:
the engine closes the last caption and marks the run done. A selector is looked up in the scene on screen first.

| Call | Effect |
|---|---|
| `scene(n)` / `scene(n, how)` | Go to scene `n` with the designed transition (below); update the address bar from `URLS` (browser frame only) |
| `say(text)` / `hush()` | Caption on / off |
| `tap(sel, ms)` | Move the pointer to the element and click it (ripple + press) |
| `moveTo(sel, ms)` / `click(sel)` | The two halves, when you need state changes between them |
| `hideCursor()` / `place(x, y, 0)` | Reset the pointer when entering a scene (`#viewport` px; its size depends on the [frame](#frame)) |
| `type(sel, text, ms)` | Character-by-character typing with a caret into a `<span>` (element or selector) |
| `wait(ms)` | Hold |
| `reveal(sel)` | Smooth-scrolls `.main` so an off-fold element is visible (auto-called by `moveTo`) |
| `spotlight(sel, { pad, dim })` / `spotlight(null)` | Dim everything but the element (rounded hole + brand ring, `pad` 8 px, `dim` 0.5); called again, the hole glides to the new element |
| `callout(sel, text, { side })` / `callout(null)` | A small brand label pointing at the element; `side` `'top'`, `'right'`, `'left'` or `'bottom'` (default: the first that fits, never into the caption zone) |
| `lift(sel)` / `lift(null)` | Raise the element(s): 4 px up, 1.03×, shadow and a brand ring (on the rounded shape, so a card's `<li>` wrapper works) |
| `countTo(sel, text, ms)` | Count the number shown to the one in `text` (`'1,284'`), ending exactly on `text` (default 900 ms) |

Automatic, so you don't have to: a `scene()` change clears spotlight, callouts and lifts; a click ends the
spotlight and callouts (the viewer watches what the click changes); `moveTo` drops a spotlight whose hole doesn't
contain its target and a scroll by `reveal` drops both; card scenes hide the pointer.

## Motion language

One set of curves and durations for the whole video, all in the engine. Consistency is the point: the same kind
of move always looks the same.

| Moment | What the engine does | Time |
|---|---|---|
| Title / outro build | logo pops (spring), name wipes in, headline words rise 70 ms apart, the rest fades up 140 ms apart | ~1.2–1.8 s |
| Card → app screen | the card lifts away, then the window rises in from below with a slight tilt | 1.24 s |
| App → app, `'page'` (default) | chrome stays put, the page's blocks build in | 0.5–1.0 s |
| App → app, `'iris'` | the next screen opens as a circle from the pointer | 0.76 s |
| App → app, `'slide'` | the next screen pushes in from the right over the old one | 0.76 s |
| App → app, `'rise'` (default without a `.page`) | the whole screen fades up | 0.52 s |
| App → card | the window steps back and fades, then the card builds | 0.64 s + build |
| Spotlight | fades in 0.45 s; glides 0.6 s between elements | |
| Callout / lift | pop in 0.56 s / rise 0.45 s | |
| Pointer | eases along a slight curve; the arrow presses on click | the `ms` you pass |

Which transition: `'page'` between screens of the same app shell (a nav click, a list to a detail). `'iris'` when
a click opens the next screen (Create lands on the new thing): it ties cause to effect, so use it at most twice
per video. `'slide'` when the flow goes to another place and back (a third-party consent page, a checkout).
Pick per kind of move and keep it: every nav click the same, every "create → result" the same.

## The step recipe

Every app step follows the same shape:

```js
scene(2);                                  // the screen builds in
say('Pick the Weekly template.');          // the caption for this step
await wait(900);                           // let the build settle: ≥ 700 ms (≥ 1300 after the window rises in)
spotlight('#templates');                   // the step's subject: the click target or the group around it
callout('#tpl-weekly', 'Weekly');          // optional: one short label
await wait(1100);                          // time to look
await tap('#tpl-weekly', 900);             // the click ends spotlight and callout
$('#tpl-weekly').classList.add('on');      // the state change the real UI makes
countTo('#total', '12', 900);              // a value it changes, if any
await wait(1300);                          // ≥ 1 s: let the result register
```

Emphasis rules:
- One subject per step: a spotlight or a lift, plus at most one callout. About every other step, not every
  step: emphasis on everything is emphasis on nothing. Steps whose subject is obvious (a big primary button
  alone on the screen) need none.
- The spotlight's subject is the next click target, or the group that holds it (a form section, a card, a
  menu). Never dim the element the pointer is about to click.
- Lift a card, row or tile when dimming would hide the context the viewer needs (the new row in a list, the
  chosen plan among others).
- Callout text is at most 4 words: the element's own UI label, or a plain name for what it is ("Your new
  project"). It names the thing; the caption says the action. Never a claim, metric or feature the code
  doesn't have. It must not cover the click target or the step's subject: pass `side` when the default does.
- Typing, toggles, selections and dialogs: change the real component's classes or text from `play()`, with the
  CSS transitions the real component has. Count a value only if the real UI shows it changing.

## Camera and auto zoom

Auto zoom is the compositor's: with the user's Auto zoom on, it eases in on each click (from the start of the
pointer move that leads to it, at least 0.6 s before it), holds 1.2 s after it and eases out over 0.8 s. A
camera move under it ruins the shot, so:

- Never transform `#stage`, `#window`, `#viewport`, a `.scene`, `.app` or `.main` yourself: no scale, translate
  or rotate, no camera moves, no CSS animations on whole screens. The engine's window entrance and exit (card ↔
  app scene changes) are the only camera moves.
- The window must be still before a click's zoom begins: after a card → app `scene()`, start the first pointer
  move at least 1.3 s later.
- The window must not move within 2 s after a click: before an app → card `scene()` (the outro), hold at least
  2.0 s after the last click.
- The engine checks both while it plays and `tools.timeline` prints each break as
  `page error: motion: …` with the wait to add. Fix every one. A `motion: scene(n): there is no …` error means
  a `scene()` call names a missing scene.

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): what the flow needs, usually 30–60 s; a short flow can be 18–28 s.
- Empty `prompt` (only Length changed; if only Frame changed, see [Frame](#frame)): retime `out`. Keep the flow, scenes, motion and caption text; change
  waits, pointer move times and typing speed, spread evenly. Shorter: trim holds toward the minimums (the
  caption hold rule, 800 ms after a state change, the settle times below). Only when that is still too long,
  drop the least important steps, with their captions and emphasis. Longer: lengthen holds and slow the moves;
  never add screens or steps.
- What things cost: `wait(ms)` ms; `moveTo(sel, ms)` ms + 80, plus 750 when it scrolls first; `click(sel)`
  350; `tap(sel, ms)` both; `type(el, text, ms)` ms per character; `scene`, `say`, `hush`, `place`,
  `hideCursor`, `spotlight`, `callout`, `lift`, `countTo` 0 (they run alongside the waits). Add them up to plan;
  `tools.timeline` gives the real number.
- Settle times to plan in (waits after `scene()`): title 3.2–3.8 s in all; first app screen ≥ 1.3 s before
  the first pointer move; later screens ≥ 0.7 s; outro ≥ 2.0 s after the last click before `scene()` and
  2.8–3.2 s on screen.

## Captions

`say(text)` starts a caption. It stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it with text-to-speech starting at the `say()`. The page
draws no caption itself, and callouts are not captions.

- Captions state what is happening ("Pick the Classic template."), one short sentence, at most 12 words. No
  marketing voice mid-flow; the claim belongs to the title and outro headlines.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji (`⌘K`, `/settings`, `→`).
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (words are whitespace-separated):
  3 words 2.55 s, 7 words 4.35 s, 12 words 6.6 s. That is the slowest voice's clip plus a small margin. It
  applies with Voice Off too, so the user can turn the voice on later without a new run. `tools.timeline`
  warns about every caption below it.
- Each step's hold is the larger of the caption rule and the pace (below).

## Verify by looking

This is not optional: it is how layout and motion bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions with start and end, pointer moves
   and clicks with target boxes, the duration) and warnings. Fix every warning, the `motion:` ones included.
   Check the duration against the target, and that every click box is the element you meant: non-zero,
   inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces: 1.5 s into
   the title, 0.4 s after each `scene()` (mid-transition), the middle of each caption, about 0.1 s after each
   click, and the last second of the outro (8–14 times). It writes PNG stills composed the way the video will
   look (format, captions in the user's style, zoom) and prints their paths. **Read every PNG** (Codex: open
   each with `view_image`).
3. **Check each still:** no oversized icons, nothing clipped at the fold or the window edge, the pointer lands
   on the element it claims to click and that element is not dimmed, the spotlight hole sits on its element,
   a callout points at its element and covers neither it nor the click target, headline words are whole (no
   clipped letters), mid-transition frames show a designed in-between (not a blank or a doubled screen), counted
   numbers end on their exact text, text isn't collapsed onto one line, the caption is readable and doesn't
   hide what the step is about, no `REPLACE:` text left, no missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800** with the backdrop. The app area (`#viewport`) depends on the [frame](#frame):
  1280×800 at stage (0, 0) (`none`, the whole stage), 1152×684 at (64, 80) (`browser`, the default), 1152×696 at (64, 68)
  (`window`) or 1024×640 at (128, 69) (`laptop`). Transcribe the app as it renders at that width (its
  breakpoints apply). The skeleton ships a 48px topbar and a 240px sidebar — measure the real shell and change
  them if it differs. Content longer than the fold scrolls, same as the app. Never move or resize the window.
- **Pace:** ~3.4 s title, 4–7 s per screen, ~3 s outro, 1 s+ hold after a state change so the viewer registers
  it. Rushed beats long, but never cut a hold below ~800 ms or below the caption hold rule.
- **`data-active` on the sidebar** must name the `NAV` id for the route being shown.
- **Sample data must be internally consistent, and derived values must actually be derived.** Totals sum to
  their parts, a count matches the list it counts, and anything the app computes — an avatar colour hashed
  from a name, an initial, a relative timestamp, a slug — is produced by the app's own helper on the exact
  string the demo shows, not chosen by eye. You can't run code, so copy the helper verbatim into the page's
  script and call it there; the page computes the value when it plays:
  ```js
  // copied from src/lib/avatar.ts
  const avatarColor = (s) => { let h = 0; for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
    return `hsl(${Math.abs(h) % 360}deg 65% 55%)`; };
  const ORG_COLOR = avatarColor(ORG_NAME);
  ```
- **Third-party screens** (an OAuth consent page, a chat message, an email) get that product's styling, not
  yours, and come and go with `'slide'`. For anything the backend renders rather than the UI — a notification,
  an email body, an exported file — find the service or template that renders it and match that output.
- **Images:** every image the real screen shows is in the demo, where the app puts it and at its size: logos,
  avatars, illustrations, empty-state art, icons. Follow each `<img>`, `Image`, `background-image`, SVG import
  and icon component to its file in `repo` (`public/`, `assets/`, …). Copy an image file (png, jpg, gif, webp,
  avif, svg) with `<tools.image> <its path in repo>`: it prints the URL to use, `assets/<name>`, in an `<img src>`
  or a `url()`. An SVG the app inlines, colours with CSS (`currentColor`) or renders from a React component is
  pasted inline instead, as it is (same `viewBox`, paths and fills; rename `id`s that clash). Never draw your own
  logo, swap in a generic icon or leave an image out.
- **Fonts:** the text uses the app's own fonts. Find where it sets them (`next/font` imports, `@font-face`,
  `@fontsource` packages, Tailwind's `fontFamily`, the `font-family` on `body` and headings), load those
  families and weights in the Google Fonts `<link>`, and set `--font-sans` and `--font-mono` (and a heading
  font, if the app has one) to the same names. Only a font Google Fonts doesn't have gets its nearest Google font.
- **Same run every time.** The app plays the page twice (a timing pass, then the capture) on a virtual clock,
  so `play()` must do exactly the same thing both times: no `Math.random`, no `fetch`, no content from
  `new Date()` (write fixed dates). CSS transitions and animations, `element.animate`, timers and
  `requestAnimationFrame` all run on that clock; nothing else moves. No `<video>`, no `animation-timeline`.
- **Render cost.** Every frame is rendered: no `backdrop-filter`, `filter: blur()` or big `box-shadow` blurs on
  large areas you add, no per-frame layout loops. The engine's layers are already budgeted.
- **Captions cover part of the frame.** In 16:9 the stage fills the height, so a bottom caption sits over its
  lower edge: the stage's bottom 120px (stage y 680 and below: `#viewport` y 680 in `none`, 600 in `browser`, 612 in `window`, 611 in `laptop`). Keep what a step is about and
  its callout out of it while its caption is up, and check it in the stills. Any other text there
  (a placeholder, hint, footer or input) collides with the caption too: while a caption is up, move or trim it, or
  keep it empty. A toast or banner the real app
  shows at the bottom stays where the app puts it: `hush()` at the click that raises it and give it ~2.4 s
  without a caption before the next `say()` (auto zoom may still hold on the click for its first 1.2 s).

## Pitfalls (all of these have bitten)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them. Every container that holds an icon needs
  `width`/`height` on its `svg` — `.btn svg`, `.sb-item svg`, `.sb-label svg`, `.cmdk svg` are already
  handled; new containers are not.
- **Clicking below the fold** puts the pointer off-canvas. `moveTo` scrolls first, but only inside `.main` —
  targets outside a `.main` must fit on screen. Spotlight or callout an off-fold element only after
  `await reveal(sel)`: a scroll drops them.
- **Toggling `.on` on scenes, or animating screens yourself.** `scene()` tracks the screen on, the window and
  the emphasis; anything else desyncs them. Use `scene(n, how)`.
- **`data-count` on an element with children** replaces them with text. Put it on the innermost span that
  holds only the number.
- **A callout over the click target** hides what the pointer clicks. Check the still; pass `side`.
- **Clicking right after the window rises in** zooms into a moving window. Respect the settle times; the
  `motion:` errors say by how much.
- **Multi-paragraph prose** needs `white-space: pre-wrap`, matching the app's `whitespace-pre-wrap`. Without
  it, paragraphs collapse into one block.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.

## Why step 2 is the whole skill

A demo built without reading the source looks fine and matches nothing: the sidebar carries sections the app
doesn't have, the empty state invents its own copy, the pointer clicks a button nobody shipped. Polish makes
this worse, not better: a beautifully lit invented screen is still a lie, and it is more convincing. It passes
every check except the one that matters, and the first person who actually uses the product spots it in a
second. Budget most of the run for reading, not markup or motion.
