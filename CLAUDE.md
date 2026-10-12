# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Scope

`desktop/` is the Replix Electron app: it turns a local project folder into a product demo video by driving the
user's installed **Claude Code CLI**. The parent repo (`../src`) is the Next.js UI prototype it was ported from.
The parent `AGENTS.md` warning about Next.js does **not** apply here: the renderer is React 19 + Vite 7 under
electron-vite, with a hash router in `src/renderer/src/router/` standing in for `next/navigation`.

Read `ARCHITECTURE.md` before changing anything that crosses processes. It is the contract for the IPC surface,
the DB schema, the on-disk layout, job kinds, `progress.jsonl`, `film.json` and the view HTML format. Keep it in
sync when you change any of those.

## Commands

```bash
npm run dev                  # electron-vite dev (Linux without setuid chrome-sandbox: npm run dev -- --noSandbox)
npm run build                # build into out/
npx electron --no-sandbox .  # run the built app
npm run typecheck            # tsc for node (main/preload/shared) and web (renderer) projects
npm run dist:linux           # package: AppImage, deb, dist/linux-unpacked/
npx vite --config src/renderer/vite.standalone.config.ts   # renderer alone in a browser (api.ts dev stub)
```

There is no lint script and no test framework. Checks are standalone scripts:

```bash
npm run check:db                                                   # migrations + save/load round trip
node --experimental-strip-types e2e/validate.check.mts             # validation/repair of Claude output
node --experimental-strip-types src/renderer/src/lib/db-sync.check.mjs   # store → DB diff
node e2e/jobs.check.mjs --folder <dir> --fake                      # jobs in the main process, fake Claude
npx electron-vite build && node e2e/full-flow.mjs --user-data <dir> --fake [--phases chat,create]
```

`e2e/full-flow.mjs` drives the built app through Playwright `_electron` and prints PASS/FAIL per feature. Use
`--fake` (`e2e/fake-claude.mjs`, seconds, free) for UI regressions. Without `--fake` it calls real Claude
(about $23 and 20+ minutes for a full run) against `--target` (default
`/home/artaza-sameen/replix-demo-target`). Phases can be re-run on the same `--user-data`. Add `--app
dist/linux-unpacked/replix` to test a packaged build. Testing env hooks (`REPLIX_E2E`, `REPLIX_USER_DATA`,
`REPLIX_CLAUDE_BIN`, …) are listed in ARCHITECTURE.md.

## Architecture in brief

- **Three TS projects, one shared contract.** `src/shared/ipc.ts` (`ReplixApi`) and `src/shared/types.ts` are
  imported by main, preload and renderer via `@shared/*`. Renderer code uses `@/*` for `src/renderer/src/*`. A
  new API method needs: the type in `ipc.ts`, a handler in `src/main/ipc/index.ts` (channel
  `"<namespace>:<method>"`), and the preload bridge in `src/preload/index.ts`.
- **Renderer is the single writer of project/demo rows.** The Zustand store (`renderer/src/lib/store.ts`) holds
  state; `lib/db-sync.ts` diffs it and sends changed rows to `db.save`. Main never writes those rows on its own.
- **Main owns the machine.** It runs SQLite (`node:sqlite`, no native modules), Claude Code processes, the
  render engine, files, the folder watcher and the share server. Long work is a job: `jobs.start(kind, input)`
  streams `JobEvent`s on `jobs:event`. The renderer applies them at app level (`lib/jobs.ts`,
  `lib/orchestrator.ts`), so leaving a page never drops a result.
- **Schema changes** append a migration to `src/main/db/migrations.ts`. Never edit a shipped migration.
- **One binary, two modes.** `src/main/index.ts` checks `--replix-render` first. If set, the same Electron binary
  is a headless render CLI (`snapshot` / `film` / `frames`): an offscreen player is stepped frame by frame
  into ffmpeg, then audio is mixed in (Kokoro TTS, music, clicks). Film renders run as a child process.
- **The skill is product code.** `resources/skill/replix-demo-video/` (SKILL.md, reference docs, the player,
  `scripts/progress.mjs`) is copied into `<userData>/projects/<id>/.claude/skills/` on every job start. Claude
  runs with that folder as cwd and the user's repo as a read-only `--add-dir`. The player in
  `player/player.js` is what both the render engine and `film.json` semantics depend on. Main validates
  everything Claude returns in `src/main/claude/validate.ts`.
- **Packaging.** The electron-builder config is the `build` key in `package.json`. Only 4 Kokoro voices ship:
  a voice added to `VOICES` in `src/main/render/audio.ts` must also be added to the `build.files` filter.
  Runtime `dependencies` are only what main needs at runtime; everything Vite bundles is a devDependency.

## Verifying work

"Done" means the change works in the real app, not only that typecheck passes. Build, run `e2e/full-flow.mjs`
(at least the phases you touched, with `--fake`), and for render or skill changes, extract and look at frames of
the produced mp4 (`ffmpeg`, `ffprobe`). A quick render check against the fixture:
`npx electron . --no-sandbox --replix-render film e2e/fixtures/film-taskly/film.json --out /tmp/rx.mp4`.

## Git

Never add AI attribution to commits or pull requests: no `Co-Authored-By: Claude ...` trailer, no "Generated with
Claude Code" line, no other credit to Claude or Anthropic. Commits are authored by the user alone.
