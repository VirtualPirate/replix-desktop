---
name: create-product-demo-video
description: "Replix Desktop's demo agent. Invoked with the path of a `job.json`: writes (v1) or edits (v2+) one self-playing HTML page that shows a flow in the user's web app, transcribed screen by screen from the real source. Replix renders that page to video and adds the captions, voice, music, format and zoom the user picked."
user-invocable: true
---

You write one file: the job's `out`, a self-playing HTML page of a user flow in the app in `repo`. Replix plays
it, records it and adds the captions, voice, music, format and zoom. You never record video.

**The one rule that matters: every screen is a transcription of the real UI, not an impression of it.**
A demo that invents layout, copy, or components is worse than no demo — it teaches viewers a product that
doesn't exist. Read the source for each screen before writing any markup for it, and read only what the flow
needs: no up-front scan of the whole codebase.

## The job

You get the path of a `job.json` (after `/create-product-demo-video`, or after a link to this skill): read it first.

| Field | Meaning |
|---|---|
| `style` | `walkthrough`: this skill. A demo's style never changes once it has a v1. |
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
Never build them into the page: no audio, no caption styling, no zoom or camera moves, no re-layout for a
portrait format. The page is always the 1280×800 stage. The frame around the app (`options.frame`) is the one
option that is part of the page: see [Frame](#frame).

When the prompt asks only for something the page must not do (another style, a frame other than `options.frame`, or one of these render
options: voice, music, captions, format, frame rate, auto zoom), leave `out` unchanged, write one or two plain sentences
for the user to `reply`, and stop. For another style the reply is exactly: "This demo is a Walkthrough, and its
style can't change. For another style, start a new demo and pick that style."
For a render option, name the option in the Tools panel that does it; for a frame other than `options.frame`, Tools › Video › Frame. A frame `changed` lists is not that: the user
picked it in Tools, so apply it as [Frame](#frame) says, even when the prompt names it too, and never answer it with a reply.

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

`options.frame` is the chrome around the app in the video: `none`, `browser`, `window` or `laptop`. It is the
only option that changes the page. Missing or unknown (an older job): this style's default, `none`. The frame
sets the size of `#viewport`, the area every scene is drawn in; the stage stays the fixed 1280×800.

| Frame | What it draws | `#viewport` | At stage |
|---|---|---|---|
| `none` (skeleton default) | nothing: the app fills the video | 1280×800 | (0, 0) |
| `browser` | 44px bar: traffic lights and an address bar (`URLS`) | 1280×756 | (0, 44) |
| `window` | 32px title bar: traffic lights, the product name centred, no address bar | 1280×768 | (0, 32) |
| `laptop` | a laptop (bezel, notch, base) on a dark `#0b0b0c` stage | 1024×640 | (128, 69) |

The laptop's notch covers `#viewport` x 458–566, y 0–14 (stage 586–694, 69–83): keep text and click targets out of it.

Each frame is a file in this skill's `assets/frames/` folder, next to `assets/skeleton.html`: `none.html`,
`browser.html`, `window.html`, `laptop.html`. A file holds two blocks with the same markers as the skeleton: a CSS
block (`/* FRAME:CSS BEGIN … */` to `/* FRAME:CSS END */`, in `<style>`) and a markup block
(`<!-- FRAME:HTML BEGIN … -->` to `<!-- FRAME:HTML END -->`, first in `#stage`). **Applying a frame** is: replace
each region in `out`, from its BEGIN line to its END line inclusive, with the same block from the frame file, and
set `data-frame` on `#stage` to the frame's name. Do not edit inside the regions, and write no size, position,
bar or bezel around `#viewport` anywhere else: the engine reads `#viewport`'s rect and works in every frame.
Only `browser` has an address bar; the others ignore `URLS`.

- **v1.** Read `options.frame` (missing: `none`). If it differs from the skeleton's (`data-frame` on `#stage` in
  `out`), apply it **before** you transcribe any screen, and transcribe at that frame's `#viewport` size: a
  laptop screen is 1024px wide, so the app's own breakpoints apply there. The skeleton's 48px topbar and 240px
  sidebar are still only a default: measure the real shell.
- **v2 and later.** If `changed` includes `frame`, or `options.frame` (missing: `none`) differs from `data-frame`
  on `#stage` in `out`, apply the new frame and fix nothing else, except what the new `#viewport` size forces: a
  screen that reflows or clips at the new size, a click target that now needs a scroll, something under the
  caption zone. Keep the scenes, copy, captions and timing. An empty `prompt` with only `frame` changed means
  exactly that, like the Length-only retime: swap, run the checks below, stop. With a `prompt` too, apply the
  frame first, then do the prompt.
- **A page made before frames.** No `data-frame` on `#stage` in `out` means the page was made before frames and
  has the browser bar, so its frame is `browser`. To apply another frame to it, first give it the skeleton's
  structure as `browser` (copy each part from `assets/skeleton.html` and `browser.html`): its bar markup
  (`<div class="browserbar">`, first in `#stage`) becomes the markup block of `browser.html`; its CSS from the
  `#stage` rule to the `#viewport` rule (the bar, dots and address bar between them) becomes the skeleton's
  `#stage` and `#viewport` rules, just above its CSS region, then the CSS block of `browser.html`; `#stage` gets
  `data-frame="browser"`; and in the engine every `$('#url').textContent = …` becomes `setUrl(…)`, with the
  skeleton's `setUrl` line before the first (only `browser` has `#url`), the skeleton's `[data-name]` line goes
  after the `[data-host]` one, and `moveTo`'s `scale` line becomes the skeleton's. Then apply the frame as usual.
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

- v1: "Finding the screens for this flow", "Reading the invite dialog", "Copying the UI", "Writing the steps
  and captions", "Checking timing", "Checking stills", "Fixing the sidebar"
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
   paraphrase product copy.

3. **Fit the skeleton to this product.** `out` already holds the skeleton: a placeholder shell, a token scale
   and the playback engine. Everything marked `REPLACE:` is a placeholder that must be swapped before any
   scene is written, because every screen inherits it:
   | In `out` | Replace with |
   |---|---|
   | `<title>` | Product name and the flow |
   | `PRODUCT` | The app's name, the host its address bar shows, and its real logo (its svg, or an `<img>` of the file `tools.image` copied) |
   | `NAV` | The sidebar transcribed from the real nav — same sections, same order, same labels |
   | `TOPBAR` | The real topbar; delete controls the app doesn't have |
   | `:root` tokens | The `:root` block from the app's stylesheet, so colour/radius/type match |
   | `ICONS` | Path data from the icon set the app actually uses |
   | Google Fonts `<link>` | The app's font families, if they are Google fonts; else the nearest Google font |
   Delete the optional CSS blocks (third-party screen, delivery panels) the flow doesn't use.

4. **Write the scenes.** One `<section class="scene" data-scene="N">` per screen, in order, between
   `<div id="viewport">` and `<div id="ripple">`. Reuse the skeleton's CSS classes (`.pagehead`, `.card`,
   `.btn`, `.seg`, `.opt`, `.chip`, `.scopeid`, `.statusbadge`, `.empty`, `.input`, `.pillbar`, `.toast`) —
   they are shaped like the output of a Tailwind/shadcn-style system, so check each against the real
   component's classes and adjust rather than assume. Add new CSS only for a component the skeleton lacks,
   and derive it from that component's actual classes.

5. **Write `play()`** and `URLS`. Title card → screens → outro. One caption per step (see
   [Captions](#captions)), timed to the target (see [Length](#length)). Interactions go through the pointer
   helpers so the viewer can follow what's being clicked.

6. **Verify by looking** (below).

## v2 and later: edit the latest version (`previous` is set)

`out` is already a copy of `previous`. Edit it; don't rebuild it.

1. Read `out` in full. It is the house style: chrome, tokens and sample data were transcribed already.
2. Work out the smallest change that does what the prompt asks. Read source only for screens that are new or
   change, with the same care as v1 step 2.
3. Edit `out`. Keep what the prompt doesn't touch: chrome, tokens, sample data, the other scenes and their
   captions. A new screen uses the same chrome; new sample data agrees with the old.
4. Keep the length: with a target, still within 10 %; on Auto, about the old length plus or minus what you
   added or removed.
5. **Verify by looking** (below).

## Length

- `length` set: the total duration (`duration` in `tools.timeline`) is within ±10 % of it. Aim at it.
- `length` is `null` (Auto): what the flow needs, usually 30–60 s; a short flow can be 15–25 s.
- Empty `prompt` (only Length changed; if only Frame changed, see [Frame](#frame)): retime `out`. Keep the flow, scenes and caption text; change waits,
  pointer move times and typing speed, spread evenly. Shorter: trim holds toward the minimums (the caption
  hold rule, 800 ms after a state change). Only when that is still too long, drop the least important steps,
  with their captions. Longer: lengthen holds and slow the moves; never add screens or steps.
- What things cost: `wait(ms)` ms; `moveTo(sel, ms)` ms + 80, plus 750 when it scrolls first; `click(sel)`
  350; `tap(sel, ms)` both; `type(el, text, ms)` ms per character; `scene`, `say`, `hush`, `place`,
  `hideCursor` 0. Add them up to plan; `tools.timeline` gives the real number.

## Captions

`say(text)` starts a caption. It stays up until `hush()`, the next `say()`, or the end. The app draws it in the
user's caption style and, with a voice on, speaks it with text-to-speech starting at the `say()`. The page
draws no caption itself.

- Captions state what is happening ("Pick the Classic template."), one short sentence, at most 12 words. No
  marketing voice mid-flow; save the claim for the title and outro.
- The voice reads the text as written: no symbols, paths, shortcuts or emoji (`⌘K`, `/settings`, `→`).
- **Hold rule: every caption stays up at least 1.2 s + 0.45 s per word** (words are whitespace-separated):
  3 words 2.55 s, 7 words 4.35 s, 12 words 6.6 s. That is the slowest voice's clip plus a small margin. It
  applies with Voice Off too, so the user can turn the voice on later without a new run. `tools.timeline`
  warns about every caption below it.
- Each step's hold is the larger of the caption rule and the pace (below).

## Engine API

Available inside `play()`. The engine records a timeline as `play()` runs (captions, pointer moves and
clicks with their target boxes); the app reads it for the voice, the captions and the zoom. So every caption
goes through `say`, every pointer action through these helpers, and nothing below the "Playback engine" line
changes except `URLS` and `play()`. `play()` just returns at the end: the engine closes the last caption and
marks the run done.

| Call | Effect |
|---|---|
| `scene(n)` | Cross-fade to scene `n`, update the address bar from `URLS` (browser frame only) |
| `tap(sel, ms)` | Move the pointer to the element and click it (ripple + press) |
| `moveTo(sel, ms)` / `click(sel)` | The two halves, when you need state changes between them |
| `hideCursor()` / `place(x, y, 0)` | Reset the pointer when entering a scene |
| `say(text)` / `hush()` | Caption on / off |
| `type(el, text, ms)` | Character-by-character typing into a `<span>` (an element, not a selector) |
| `wait(ms)` | Hold |
| `reveal(el)` | Auto-called by `moveTo` — smooth-scrolls `.main` so off-fold targets are visible |

## Verify by looking

This is not optional: it is how layout bugs get caught. Report "Checking stills" while you do it.

1. **Timeline.** Run `<tools.timeline>`. It prints the timeline (captions with start and end, pointer moves
   and clicks with target boxes, the duration) and warnings. Fix every warning. Check the duration against
   the target, and that every click box is the element you meant: non-zero, inside the 1280×800 stage.
2. **Stills.** Run `<tools.frames> <t1,t2,…>` with times in seconds, comma-separated, no spaces: the middle
   of each caption, about 0.1 s after each click, and the first second of each scene (6–12 times). It writes
   PNG stills composed the way the video will look (format, captions in the user's style, zoom) and prints
   their paths. **Read every PNG** (Codex: open each with `view_image`).
3. **Check each still:** no oversized icons, nothing clipped at the fold or the stage edge, the pointer lands
   on the element it claims to click, text isn't collapsed onto one line, the caption is readable and doesn't
   hide what the step is about, no `REPLACE:` text left, no missing fonts, icons, images or logos.
4. Fix and re-run both until clean.

Finish with one short line: what the video shows and how long it is.

## Conventions

- **Stage is a fixed 1280×800**; the frame decides how much of it is the app (`#viewport`): 1280×800 (`none`),
  1280×756 (`browser`), 1280×768 (`window`) or 1024×640 (`laptop`), see [Frame](#frame).
  The skeleton ships a 48px topbar, a 240px sidebar and a 1152px page — measure the real shell and change
  them if it differs. Content longer than the fold scrolls, same as the app.
- **Pace:** ~2.8s title, 3–6s per screen, 1s+ hold after a state change so the viewer registers it. Rushed
  beats long, but never cut a hold below ~800ms or below the caption hold rule.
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
  yours. For anything the backend renders rather than the UI — a notification, an email body, an exported
  file — find the service or template that renders it and match that output, not what the app's own
  components would produce.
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
  `new Date()` (write fixed dates).
- **Captions cover part of the frame.** In 16:9 the stage fills the height, so a bottom caption sits over
  its lower edge. Keep what a step is about out of the bottom ~120px while its caption is up, and check it in
  the stills. Any other text there (a placeholder, hint, footer or input) collides with the caption
  too: while a caption is up, move or trim it, or keep it empty.

## Pitfalls (all of these have bitten)

- **Inline `svg()` icons render huge** unless a CSS rule sizes them. Every container that holds an icon needs
  `width`/`height` on its `svg` — `.btn svg`, `.sb-item svg`, `.sb-label svg`, `.cmdk svg` are already
  handled; new containers are not.
- **Clicking below the fold** puts the pointer off-canvas. `moveTo` scrolls first, but only inside `.main` —
  targets outside a `.main` must fit on screen.
- **Multi-paragraph prose** needs `white-space: pre-wrap`, matching the app's `whitespace-pre-wrap`. Without
  it, paragraphs collapse into one block.
- **Editing the wrong file.** `previous` is the user's last version and stays as it is; `out` is yours.

## Why step 2 is the whole skill

A demo built without reading the source looks fine and matches nothing: the sidebar carries sections the app
doesn't have, the empty state invents its own copy, the pointer clicks a button nobody shipped. It passes
every check except the one that matters, and the first person who actually uses the product spots it in a
second. Budget most of the run for reading, not markup.
