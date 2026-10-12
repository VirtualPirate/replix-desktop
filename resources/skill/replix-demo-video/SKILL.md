---
name: replix-demo-video
description: "Replix's demo-video pipeline. Invoked by the Replix desktop app as `/replix-demo-video <analyze|film|refresh> <job.json>`: analyze a product's codebase into views (HTML transcriptions of its real screens) and analysis.json; film a storyboard into film.json and an mp4 with Replix's render engine; refresh views whose source changed."
user-invocable: true
---

Arguments: `$ARGUMENTS` → `<mode> <job.json>`.

You are running headlessly inside the Replix desktop app. **Nobody can answer questions**: decide,
keep going, and finish. The user watches progress lines you emit; the app reads the files you write.

## Ground rules (every mode)

1. **Read the job file first.** Every path in it is absolute. Its `tools` give exact command lines:
   - `tools.progress` → append a progress line: `<tools.progress> log "Found 214 files"` (kinds below).
   - `tools.render` → Replix's render CLI (`snapshot`, `frames`, `film`; see reference/film-spec.md).
   - `tools.check` → static checks: `<tools.check> view|analysis|film <path>`.
   - `tools.ffmpeg` / `tools.ffprobe` → ffmpeg binaries.

   Only these commands, `node`, `ffmpeg`/`ffprobe`, `mkdir`, `ls`, `cp` and `wc` are allowed in
   Bash. Paste the tool command lines literally, one command per Bash call: no shell variables, no
   `&&`/`;`/pipes, no `cd` — anything else is denied automatically.
2. **The user's project (`job.projectDir`) is read-only.** Read, Glob and Grep it freely. Write only
   inside your working directory (the job's output folders). Never install packages, start the
   product, use the network, or run git commands that change anything.
3. **Transcribe, never invent.** Screens, copy, colours and icons come from the source code. Read
   [reference/views.md](reference/views.md) before writing or fixing any view.
4. **Look at what you make.** Snapshot/frame it and Read the image. A file that passes a check but looks
   wrong is wrong.
5. **Report progress** as you go (`log` = a finished step, `active` = the step in progress):
   `log <label>` · `active <label>` · `view <id>` · `counts <screens> <features> <workflows>` ·
   `step <open|prepare|narration|music|captions|final>` · `scene <i> <n>` · `pct <0-1>`.
   Labels are short, plain sentences: "Found 214 files", "Detected a Next.js app", "Transcribing the
   board".
6. Finish with the output files in place. If something can't be done perfectly, do the best faithful
   version and say so in your final message (and in `notes` where the mode has one).

---

## Mode: analyze

Job: `{ mode, projectDir, outDir, appUrl, fileCount, progress, tools, limits: { maxViews } }`.
Outputs: `<outDir>/views/<id>.html` (one per view), `<outDir>/notes.md`, `<outDir>/analysis.json`.

1. `active "Reading your code"`. Glob the project (skip node_modules, build output, .git) to see its
   shape. Then `log "Found <fileCount> files"` (use `job.fileCount`).
2. Detect the stack from package.json and config files → `log "Detected a <framework>"`
   (e.g. "Detected a Next.js app").
3. **Map every screen.** Find the router (an `app/` or `pages/` tree, a `<Routes>` block, a route
   manifest, server templates) and list every user-facing route with its page component. Note whether
   a sign-in screen guards the app (`hasLogin`). → `log "Found <N> screens"`.
4. **Learn the house style.** Read the root layout/shell (sidebar, header), the global stylesheet and
   theme tokens, the design-system primitives and the icon library, and where sample/mock/seed data
   lives. Write `<outDir>/notes.md` for the transcribers: framework; the `:root` tokens to copy
   (verbatim CSS); font stack; the shell's structure with exact nav labels in order and the
   `data-target` id each shell element must use in every view (`nav-<slug>`, `search`, `user-menu`…);
   icon set and sizes; where the sample data comes from; anything easy to get wrong.
5. **Choose the views**: up to `limits.maxViews` distinct screens that best show the product, in tour
   order (see [reference/analysis.md](reference/analysis.md) → views). For each: id, name, route, the
   source files that render it, and the state to draw. → `active "Transcribing <N> screens"`.
6. **Transcribe them in parallel.** Launch one subagent per view (Agent tool, `general-purpose`), all
   in a single message so they run at once. Give each this brief, filled in:
   > Transcribe the "<name>" screen (route `<path>`) of the product in `<projectDir>` into
   > `<outDir>/views/<id>.html`, following `<skill dir>/reference/views.md` exactly. House style and
   > shell target ids: `<outDir>/notes.md`. Start from these source files: <list>; read every
   > component they render. Draw this state: <state>. Then verify by looking: run
   > `<tools.render> snapshot <outDir>/views/<id>.html <outDir>/check/<id>.png <outDir>/check/<id>.targets.json`,
   > Read the PNG, compare it with the source, run `<tools.check> view <outDir>/views/<id>.html`, and
   > fix until both are clean. Then run `<tools.progress> view <id>`. Do not edit any other view.
   > Reply with: the data-target ids you used, the best default target, the source files you read
   > (relative to the project), and anything you could not transcribe faithfully.

   While they work, continue with step 7. If the Agent tool is unavailable, transcribe the views
   yourself one by one with the same steps.
7. **Features, flows, interactions** from the code you read (components, handlers, routes):
   `log "Found <N> features"`, `log "Mapped <N> flows"`, then `counts <screens> <features> <workflows>`.
8. When every subagent has reported, **review the views yourself**: Read each `<outDir>/check/<id>.png`.
   Fix any view that doesn't match its source or is inconsistent with the others (same shell, same
   tokens, same ids for shared elements), re-snapshot, and re-run `<tools.progress> view <id>` for
   each one you changed.
9. Write `<outDir>/analysis.json` per [reference/analysis.md](reference/analysis.md), including 4
   product-specific `suggestions` and 8–12 `ideas`. Run `<tools.check> analysis <job.json>` and fix
   until it prints `OK`.
10. `log "Ready to plan your video"`.

## Mode: film

Job: `{ mode, jobDir, projectDir, analysisDir, viewsDir, product, login, brief, scenes, settings,
format, previous, film, out: { film, video, thumb, result }, progress, tools }`.
`job.film` is a ready-made film.json (views, scenes with `view`+`fx`, captions, brand, audio) built
from the storyboard. Your job is to make it **play like the real product**, then render it.
Read [reference/film-spec.md](reference/film-spec.md) first: it defines film.json, every fx and
step the player supports, and the render CLI. In short, a scene's optional `steps` are
`{ "at": 0–1 of the scene's action, "do": "move"|"click", "target" }`, `{ "at", "do": "view", "view" }`
(swap to another view id from `film.views`), `{ "at", "do": "type", "target", "text" }` and
`{ "at", "do": "scroll", "y" }`, in time order.

1. `step open`. Read the storyboard (`job.scenes`), `job.film`, and every view HTML it uses. If
   `job.previous` is set, read `<previous>/film.json` and reuse its steps and view variants for scenes
   that didn't change (same view, title and narration).
2. `step prepare`. For each scene, decide what the viewer should *see happen*. Keep each scene's `id`,
   `screen`, `title`, `duration`, `narration` and `fx` exactly as given (the user chose them); `view`
   starts equal to `screen` and may point at a variant of that screen. Add `steps` only where the scene's
   title or narration implies an interaction a static view can't show, e.g.:
   - creating something → move to the button, click, `view` swap to a transcribed "after" state
     (dialog open / new item in the list), `type` into its field;
   - switching tabs, opening a menu or a detail → click, then `view` swap to that state.
   A state you need that no view shows is a **view variant**: write it to `<jobDir>/views/<name>.html`
   by reading the source for that state (same contract as reference/views.md; start from the base
   view's HTML so everything else stays identical), add it to `film.views` with a path relative to
   film.json, snapshot it and Read the PNG. Keep steps few and purposeful; every target a step uses
   must exist in the view on screen at that moment.
3. **Login**: if `login.mode` is `"test"` and `login.email` is set, the signed-in user shown in any
   view (avatar, account menu, "signed in as") is that email (variants under `<jobDir>/views/`).
4. **Before you share**: look for sensitive values in the views this film uses (real-looking emails,
   names of real customers, API keys, tokens, internal URLs, phone numbers). Replace them with sample
   values in a variant under `<jobDir>/views/` (never edit files in `viewsDir`) and record each one
   for result.json (`{ "text": "Replaced an email address on the Settings screen", "scene": 2 }`,
   scene is 1-based).
5. Write `out.film`. Run `<tools.check> film <job.json>` until `OK`.
6. **Verify cheaply**: render stills with `<tools.render> frames <out.film> <jobDir>/check <t1,t2,…>`
   (comma-separated seconds; it prints the PNG paths and any warnings) at 2–3 times inside each scene (seconds from the start of the film: start of action, right after
   the click, near the end) and Read them. Check the cursor lands on what the narration talks about,
   zoom frames the target, callouts don't cover it, variant views line up with the base view
   (no jump in layout), text is legible. Fix and re-check.
7. **Render**: `<tools.render> film <out.film> --format <format> --out <out.video> --thumb <out.thumb> --progress <progress>`
   (give the Bash call a long timeout, e.g. 1800000 ms). Don't emit `scene`/`pct` lines yourself;
   the renderer writes them.
8. **Look at the result**: extract 4–6 frames spread over the video with
   `<tools.ffmpeg> -y -loglevel error -ss <t> -i <out.video> -frames:v 1 <jobDir>/check/v<t>.png` and Read them.
   If something is clearly broken, fix film.json and render again (at most twice).
9. Write `out.result`: `{ "protected": [ … ], "notes": "<one or two sentences: what you added (steps,
   variants) and anything you couldn't do>" }` (`protected` may be empty).

## Mode: refresh

Job: `{ mode, projectDir, outDir, viewsDir, views: [{ id, name, path, sourceFiles }], changedFiles,
progress, tools }`. The product's code changed; some views are stale.

For each view in `job.views`:
1. `active "Updating <name>"`. Read `<viewsDir>/<id>.html` (the current transcription), the changed
   files that concern it and its `sourceFiles` (follow imports to components that changed).
2. Write `<viewsDir>/<id>.next.html`: the current view with the changes applied, transcribed from the
   new source per reference/views.md. **Keep every existing `data-target` id** for elements that still
   exist (scenes aim at them); new elements get new ids; removed elements lose theirs.
3. Snapshot it to `<outDir>/check/<id>.next.png`, Read it, compare with the old snapshot
   (`<viewsDir>/<id>.png`) and the source, fix until faithful. Run `<tools.check> view` on it.
4. `<tools.progress> view <id>`.

If a view's screen didn't visibly change, still write `<id>.next.html` (identical copy) and report it.
