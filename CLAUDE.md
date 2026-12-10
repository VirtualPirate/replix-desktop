# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Scope

`desktop/` is the Replix Electron app: it turns a local project folder into a product demo video by driving the
user's installed **Claude Code CLI** or **Codex CLI** (the demo's model picks which). One flow only: pick a
folder, type a prompt, get a demo video, then refine it with more prompts or option edits (every run is a new
version). The parent repo (`../src`) is the Next.js UI
prototype it was ported from.
The parent `AGENTS.md` warning about Next.js does **not** apply here: the renderer is React 19 + Vite 7 under
electron-vite, with a hash router in `src/renderer/src/router/` standing in for `next/navigation`.

Read `ARCHITECTURE.md` before changing anything that crosses processes. It is the contract for the IPC surface,
the DB schema, the on-disk layout, job kinds, `job.json`, `progress.jsonl`, the timeline and the render CLI. Keep
it in sync when you change any of those.

## Commands

```bash
npm run dev                  # electron-vite dev (Linux without setuid chrome-sandbox: npm run dev -- --noSandbox)
npm run build                # build into out/
npx electron --no-sandbox .  # run the built app
npm run typecheck            # tsc for node (main/preload/shared) and web (renderer) projects
npm run dist:linux           # package: AppImage, deb, dist/linux-unpacked/
node scripts/make-icon.mjs      # rewrite build/icon.png (the app icon) from the logo SVG in the script
git tag v<version> && git push origin v<version>   # release: CI drafts a GitHub release (README › Release)
npx vite --config src/renderer/vite.standalone.config.ts   # renderer alone in a browser (api.ts dev stub)
```

There is no lint script and no test framework. Checks are standalone scripts:

```bash
npm run check:db                                                   # migrations (the frame one too) + save/load round trip + option rules (checkOptions, frames, runKind)
node --experimental-strip-types src/renderer/src/lib/db-sync.check.mjs   # store → DB diff
node src/main/render/zoom.check.mjs                                # auto zoom keyframes
npx electron-vite build && node e2e/full-flow.mjs --user-data <dir> --fake [--phases v1,v2,pills]
```

`e2e/full-flow.mjs` drives the built app through Playwright `_electron` and prints PASS/FAIL per feature. Use
`--fake` (`e2e/fake-claude.mjs` and `fake-codex.mjs`, seconds, free) for UI regressions. `--real` calls the real
`claude` and `codex` (minutes and real money per version: ask first) against `--target` (default
`$REPLIX_DEMO_TARGET`, required with `--real`); one of the two is required. Phases can be re-run on the same
`--user-data`. The `userstyle` phase makes a style from a generated test video (`REPLIX_PICK_VIDEO`; fake-claude
answers `/write-video-style` as the writer). Add `--app dist/linux-unpacked/replix` to test a packaged build. Testing env hooks (`REPLIX_E2E`,
`REPLIX_USER_DATA`, `REPLIX_CLAUDE_BIN`, `REPLIX_CODEX_BIN`, …) are listed in ARCHITECTURE.md.

## Architecture in brief

- **Three TS projects, one shared contract.** `src/shared/ipc.ts` (`ReplixApi`) and `src/shared/types.ts` are
  imported by main, preload and renderer via `@shared/*`. Renderer code uses `@/*` for `src/renderer/src/*`. A
  new API method needs: the type in `ipc.ts`, a handler in `src/main/ipc/index.ts` (channel
  `"<namespace>:<method>"`), and the preload bridge in `src/preload/index.ts`.
- **Renderer is the single writer of project/demo rows.** The Zustand store (`renderer/src/lib/store.ts`) holds
  state; `lib/db-sync.ts` diffs it and sends changed rows to `db.save`. Main never writes those rows on its own
  (migrations excepted: migration 4 backfills `options.frame`), but a removal in `db.save` deletes that demo's or project's folder (kept while a duplicate still uses its files).
  The user's tracks (`music.*`) and styles (`styles.*`, style jobs) are the other way round: main writes those rows
  and the store only lists them (`tracks`, `userStyles`).
  `lib/orchestrator.ts` routes a Send (`runKind` in `src/shared/options.ts`): text, a yellow Length or Frame pill or
  no version yet → `make` job (fresh Claude Code or Codex process, the model's agent); other yellow pills only →
  `render` job (no agent).
- **Main owns the machine.** It runs SQLite (`node:sqlite`, no native modules), Claude Code and Codex
  processes, the render engine and files. Long work is a job: `jobs.start(kind, input)`
  streams `JobEvent`s on `jobs:event`. The renderer applies them at app level (`lib/jobs.ts`), so leaving a page
  never drops a result.
- **Schema changes** append a migration to `src/main/db/migrations.ts`. Never edit a shipped migration.
- **One binary, two modes.** `src/main/index.ts` checks `--replix-render` first. If set, the same Electron binary
  is a headless render CLI (`video` / `frames` / `timeline`): the agent's `index.html` plays in an offscreen
  compositor (`resources/render/`) on a virtual clock and is stepped frame by frame into ffmpeg, with letterbox,
  auto zoom and captions; then audio is mixed in (Kokoro TTS per caption, music, clicks, the page's sound cues). App renders run the CLI
  as a child process. Caption styles have one resolver, `src/shared/captions.ts`, used by the app's preview and
  the render (each with its own font families).
- **The skills are product code.** Ten, one per demo style (`STYLES` in `src/shared/options.ts`, folder map
  `skillDir` in `src/main/paths.ts`): `resources/skill/create-product-demo-video/` (walkthrough),
  `create-polished-demo-video/` (polished), `create-launch-demo-video/` (launch), `create-spotlight-demo-video/`
  (spotlight), `create-neon-demo-video/` (neon), `create-airy-demo-video/` (airy), `create-aurora-demo-video/` (aurora), `create-halo-demo-video/` (halo), `create-kinetic-demo-video/` (kinetic) and `create-sky-demo-video/` (sky), each with SKILL.md, `assets/skeleton.html` with the playback engine that records `window.__timeline`,
  and `scripts/progress.mjs` (a skeleton's own images, in its `assets/assets/`, seed every v1's `assets/`).
  An eleventh, `resources/skill/write-video-style/`, is the **writer**: a `style` job runs it
  (Claude Code only, in `<userData>/styles/<id>/`) on a video the user picked in the style browser and it generates a
  **user style**, a skill of the same shape (`styles/<id>/pass<N>/skill/create-custom-demo-video`, `skillDir` for an
  `s-…` id) that make jobs then run like a built-in one (ARCHITECTURE.md › The style job).
  The job's skill alone is copied on every job start into `<userData>/projects/<id>/.claude/skills/` (Claude Code,
  which runs with the project folder as cwd) or `demos/<demoId>/v<N>/work/.agents/skills/` (Codex,
  `main/claude/codex.ts`, which runs in that `work/` folder, all its sandbox can write). The user's repo is read-only
  (Claude Code: `--add-dir` with deny rules; Codex: its sandbox reads anywhere). The agent writes only `out`, the
  version's `index.html` (Codex: `work/index.html`, which Replix copies out), or `reply.txt`, its answer to a prompt
  the page can't do. Codex's sandbox can't start the render engine, so Replix runs its `timeline` and `frames` for it
  (`main/claude/checks.ts`, `resources/skill/check.mjs`). The timeline (captions, pointer; the launch, spotlight, neon,
  airy, aurora, halo, kinetic and sky skeletons add `camera` and `sfx`) is the contract between the skeleton and the render engine.
- **Packaging.** The electron-builder config is the `build` key in `package.json`. CI
  (`.github/workflows/ci.yml`) packages each platform on its own native runner (ffmpeg-static and sharp
  binaries are host-arch) and drafts the release on a tag in the public `VirtualPirate/replix-desktop-release` repo (releases live apart from the source);
  publishing it there feeds the in-app updater and that repo's `apt.yml` (the apt repository on its GitHub Pages). Only 4 Kokoro voices ship:
  a voice added to `VOICES` in `src/main/render/audio.ts` must also be added to the `build.files` filter.
  Runtime `dependencies` are only what main needs at runtime; everything Vite bundles is a devDependency.

## Verifying work

"Done" means the change works in the real app, not only that typecheck passes. Build, run `e2e/full-flow.mjs`
(at least the phases you touched, with `--fake`), and for render or skill changes, extract and look at frames of
the produced mp4 (`ffmpeg`, `ffprobe`). A quick render check of any version's page:
`npx electron . --no-sandbox --replix-render video <userData>/projects/<p>/demos/<d>/v1/index.html --out /tmp/rx.mp4`.

## Git

Never add AI attribution to commits or pull requests: no `Co-Authored-By: Claude ...` trailer, no "Generated with
Claude Code" line, no other credit to Claude or Anthropic. Commits are authored by the user alone.
`.githooks/commit-msg` (enabled by `npm install`'s `prepare`: `core.hooksPath`) drops Cursor's and Claude's credit lines.
