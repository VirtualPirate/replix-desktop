# Views: transcribing one screen

A **view** is one screen of the user's product redrawn as a single self-contained HTML file. Replix
snapshots it to a PNG (the thumbnail the user sees), measures its targets, and films it: the cursor
glides to targets, clicks, zooms in, highlights. The video is only as true as the views.

**The one rule that matters: every view is a transcription of the real UI, not an impression of it.**
A view that invents layout, copy or components is worse than no view: it teaches viewers a product
that doesn't exist. Read the source for the screen before writing any markup for it.

## Contract

- File: `<views dir>/<id>.html`. `id` is kebab-case (`dashboard`, `project-board`, `new-project`).
- Exactly **1280×720 CSS px**, the app's own viewport at desktop width. No browser window, address
  bar or device frame: the player adds framing. Start every file with:
  ```html
  <!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1280px;height:720px;overflow:hidden}
  *{box-sizing:border-box}
  /* … */
  </style></head><body>…</body></html>
  ```
- **Self-contained**: inline `<style>` and inline `<svg>`. No `<script>`, no `<link>`, no `@import`,
  no `http(s)://` URL anywhere (images, fonts, CSS). Images the product ships (a logo in `public/`)
  go in as inline SVG, or as a `data:` URI when the file is under ~150 KB. Anything else: draw it.
- **Targets**: every element a scene might point at carries both attributes:
  `data-target="<kebab-id>"` and `data-label="<human label>"`, e.g.
  `<button data-target="new-task" data-label="New task button">`. Put them on nav items, primary and
  secondary buttons, inputs, tabs, cards, list rows, chart areas, avatars, menus — 10 to 35 per view.
  - Ids are unique within a view, descriptive and stable: `new-project`, `nav-reports`,
    `card-homepage-hero`, `stat-due`, `search`. The same shell element uses the same id in every view
    (`nav-home`, `nav-settings`, `search`, `user-menu`), as listed in `notes.md`.
  - Labels read naturally after "the": `New task button`, `Reports in the sidebar`, `Due this week card`.
  - A target must be visible inside the 1280×720 frame with a real box (not `display:contents`, not
    zero-sized, not clipped). Put the attribute on the element whose box you want highlighted.
- **Static**: no animations, transitions, hover or focus styles. Draw the resting state; for a
  screen whose point is a state (an open dialog, a filled form, a toast), draw that state.

## How to transcribe

1. **Read the source for the screen**: the route/page file, every component it renders, the shared
   layout (shell, sidebar, header), the design-system primitives (`components/ui/` or wherever they
   live), and the global stylesheet. Also read anything that *generates* strings the screen shows:
   formatters, derived names, constants, i18n files, mock/seed/fixture data.
2. **Copy, don't paraphrase.** Every visible string comes from the source verbatim: headings, button
   labels, placeholders, empty-state copy, nav labels, column names. Same order, same casing.
3. **Styles from the code.** Copy the `:root` tokens (colours, radii, spacing, type scale) from the
   app's stylesheet. Translate utility classes (Tailwind etc.) into plain CSS by what they compute to
   (`px-4` → `padding:0 16px`, `text-sm` → `font-size:14px;line-height:20px`, `rounded-lg`,
   `gap-2`…), using the project's own theme/config values when it overrides the defaults. Use the
   breakpoint layout that applies at 1280px wide.
4. **Fonts**: use the product's `font-family` stack. Never link a web font; if the product loads one
   (next/font, Google Fonts), keep its name first in the stack and add close system fallbacks
   (`Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`).
5. **Icons**: inline `<svg>` with explicit `width`/`height` at the size the product renders them.
   Copy path data from the icon package when it is installed (`node_modules/<icon-lib>/…`); when it
   isn't, draw a clean, recognisable version of the same glyph in the same style (stroke vs fill,
   weight). Never use emoji or text in place of an icon.
6. **Data**: use the product's own sample/seed/mock data when it has some. Otherwise write realistic,
   domain-appropriate data. It must be internally consistent: totals sum to their parts, a count
   matches the list it counts, dates line up, avatar initials match names. Anything the app derives
   (initials, colours hashed from a name, relative times, slugs) is produced by running the app's own
   helper on the exact string you show — lift it out and run it with `node -e`.
7. **Privacy**: never copy real credentials, API keys, tokens, real customer emails or names from
   `.env`, configs, fixtures or logs. Use sample values (`ava@example.com`).
8. **Theme**: the product's default theme. If it supports both, light unless the product is
   dark-first.

## Verify by looking (not optional)

Snapshot the view with the render CLI from job.json `tools.render`, into the check folder (never over
the files Replix owns):

```bash
<tools.render> snapshot <views dir>/<id>.html <out dir>/check/<id>.png <out dir>/check/<id>.targets.json
```

Then **Read the PNG** and compare it with the source you read. Check:

- Layout matches the code: sidebar width, header height, column count, card grid, spacing rhythm.
- Copy is verbatim; nothing invented; nothing missing that is visible at 1280×720.
- No oversized icons (an `<svg>` without width/height renders huge), no text collapsed onto one line
  (multi-paragraph prose needs `white-space:pre-wrap`), no overflow, nothing clipped that the real
  app shows above the fold, no broken characters.
- `targets.json` lists every target with a non-zero box inside 0…1280 × 0…720.

Also run `node <skill dir>/scripts/check.mjs view <views dir>/<id>.html` — it lists missing labels,
duplicate ids, scripts and external URLs. Fix and re-snapshot until both the picture and the check
are clean. Two or three rounds is normal.

## Pitfalls (all of these have bitten)

- **Inline SVG renders huge** unless it has `width`/`height` (or CSS sizing). Size every icon.
- **`100vh`/`100%` heights**: the body is 720px; the shell should fill it exactly, with the main area
  scrolling/clipping inside (`overflow:hidden`), like the real app.
- **Truncation**: the real app's `truncate`/`line-clamp` means `white-space:nowrap; overflow:hidden;
  text-overflow:ellipsis` (or `-webkit-line-clamp`). Without it, long titles wrap and push layout.
- **Flex children** that should shrink need `min-width:0`.
- **`display:contents` or inline elements with targets** measure as zero or wrong boxes. Use a block
  or inline-block element.
- **Gradients, shadows and borders** come from the tokens, not taste. A shadow the app doesn't have
  is an invention.
- **Placeholders vs values**: an empty input shows its placeholder in the placeholder colour; a filled
  one shows the value in the text colour. Don't mix them up.
- **Off-screen content**: if the real page is longer than 720px, transcribe the top of it; the fold
  clips the rest (no scrollbars drawn unless the app draws custom ones).
