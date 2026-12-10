# Contributing to Replix Desktop

Bug reports, fixes and new features are welcome. For anything bigger than a small fix, open an issue first so we
can agree on the approach before you write the code.

## Set up

You need Node 22 or later. To run a real demo you also need [Claude Code](https://docs.claude.com/en/docs/claude-code)
or [Codex](https://github.com/openai/codex) installed and signed in. The fake agents in `e2e/` cover most UI work
without either one.

```bash
git clone https://github.com/VirtualPirate/replix-desktop.git
cd replix-desktop
npm install       # also downloads the Kokoro voice model into resources/models/
npm run dev       # on Linux without a setuid chrome-sandbox: npm run dev -- --noSandbox
```

## Before you change code

- Read [ARCHITECTURE.md](ARCHITECTURE.md) if your change crosses processes (main, preload, renderer). It is the
  contract for the IPC surface, the database schema, the files on disk, jobs and the render CLI. If you change one
  of those, update ARCHITECTURE.md in the same pull request.
- [CLAUDE.md](CLAUDE.md) lists every command and check, and how the code is laid out.
- A database change adds a new migration to `src/main/db/migrations.ts`. Never edit a migration that has shipped.

## Check your change

There is no unit test framework. Run these before you open a pull request:

```bash
npm run typecheck
npm run check:db
npx electron-vite build && node e2e/full-flow.mjs --user-data /tmp/replix-e2e --fake
```

The end-to-end run drives the built app with fake agents and prints PASS or FAIL for each feature. It is free and
takes a few minutes. Use `--phases` to run only the phases you touched. If you changed rendering or a skill in
`resources/skill/`, also render a video and look at its frames.

## Pull requests

- Keep each pull request to one change, and describe what it does and how you checked it.
- Add screenshots for UI changes.
- CI builds and tests every pull request. For contributors outside the project, a maintainer approves the run
  first.
- Do not commit generated files, `node_modules/`, `out/`, `dist/` or anything in `resources/models/`.
- Bundled media (music, fonts, voices) must have a licence that allows redistribution, with a row in the
  `LICENSES.md` file of its folder.

## Licence

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
