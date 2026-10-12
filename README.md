# Replix Desktop

Replix turns a product's real code into a finished demo video. Pick a project folder on your computer;
**Claude Code** (the CLI already installed on your machine) reads the code and transcribes the product's
screens, you plan a storyboard with Replix in a chat, and Replix films it into an mp4 with narration, music and
captions.

This is the Electron app built from the UI prototype in `../src`. Everything the prototype mocked is real here.
How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md).

## Requirements

- Node 20.9+ and npm (to build)
- [Claude Code](https://docs.claude.com/en/docs/claude-code) installed and signed in (`claude` on your PATH)
- ffmpeg is optional: the system one is used if present, otherwise the bundled `ffmpeg-static`
- First narration downloads the Kokoro voice model (~90 MB) into `~/.cache/replix`

## Run

```bash
npm install
npm run dev          # electron-vite dev (add --noSandbox on Linux without a setuid chrome-sandbox)
npm run build        # production build into out/
npx electron --no-sandbox .   # run the built app
```

Data lives in `~/.config/Replix` (Linux), `~/Library/Application Support/Replix` (macOS):
`replix.db` (SQLite) and `projects/<id>/…` (analysis, views, rendered versions).

## Package

```bash
npm run dist:linux   # electron-vite build + electron-builder → dist/ (AppImage, deb, linux-unpacked/)
npm run dist         # same, for the OS you run it on
```

electron-builder's config is the `build` key in `package.json`; the icon is `build/icon.png`. Linux x64 output:

| Artifact | Size |
|---|---|
| `dist/Replix-0.1.0.AppImage` | 199 MB |
| `dist/replix-desktop_0.1.0_amd64.deb` | 158 MB (482 MB installed) |
| `dist/linux-unpacked/replix` | the app folder, 482 MB |

Electron itself is 283 MB of that. The rest is mostly the bundled ffmpeg (77 MB) and ffprobe (62 MB), onnxruntime
(21 MB), libvips (16 MB, loaded by transformers.js through sharp), the app bundle, and `resources/skill` +
`resources/music`, which sit next to `app.asar` (extraResources) because Claude Code reads the skill from disk.

Only the main process's runtime dependencies are packaged (`kokoro-js` and its tree, `ffmpeg-static`,
`ffprobe-static`); Vite bundles everything the UI uses, so those packages are devDependencies. `build.files`
drops onnxruntime-web, the onnxruntime and ffprobe binaries for other platforms and CPUs, onnxruntime's CUDA/TensorRT
providers, transformers.js' web builds, and the Kokoro voices Replix doesn't offer (keep it in sync with `VOICES` in
`src/main/render/audio.ts`). Native libraries and the ffmpeg/ffprobe binaries are unpacked from the asar.

Linux sandbox: Chromium's sandbox needs unprivileged user namespaces or a setuid `chrome-sandbox`. The AppImage's
launcher adds `--no-sandbox` by itself when user namespaces aren't usable (e.g. Ubuntu 24.04's AppArmor restriction),
and the deb's install script sets up `chrome-sandbox` or an AppArmor profile. Running `dist/linux-unpacked/replix`
directly on such a machine needs `--no-sandbox`, like `npx electron` does. The render CLI child always gets
`--no-sandbox` on Linux.

macOS (dmg) and Windows (nsis) targets are configured but have not been built or tested. Build each on its own OS:
ffmpeg-static downloads the binary for the OS it is installed on, and the file filters keep the build machine's
platform. Nothing is signed or notarized, and there is no auto-update.

Check a packaged build:

```bash
node e2e/full-flow.mjs --fake --app dist/linux-unpacked/replix --user-data /tmp/rx-e2e
dist/linux-unpacked/replix --no-sandbox --replix-render film e2e/fixtures/film-taskly/film.json --out /tmp/rx.mp4
```

## Stack

Electron 44 · electron-vite 5 · React 19 + Vite 7 · Tailwind CSS 4 · TypeScript · Zustand ·
[assistant-ui](https://www.assistant-ui.com/) for the chat · SQLite via the built-in `node:sqlite` with
versioned migrations (`src/main/db/migrations.ts`) · IPC through a typed contract (`src/shared/ipc.ts`) ·
kokoro-js for narration · ffmpeg.

## The flow

| Step | What happens for real |
|---|---|
| Setup | Finds `claude` (PATH, login shell, common locations) and runs `claude --version` |
| New project | Native folder picker (or drop a folder); counts files |
| Reading your code | `claude -p "/replix-demo-video analyze …"`: Claude maps routes, features and flows and transcribes up to 8 screens as 1280×720 HTML "views"; the app snapshots each view as it lands |
| Brief → storyboard | A Claude prompt plans scenes on the real views (targets, zoom, cursor, callouts, transitions, narration) |
| Chat | assistant-ui thread; Claude streams a reply and returns storyboard edits that apply live |
| Create demo video | `claude -p "/replix-demo-video film …"`: Claude turns the storyboard into `film.json` (adding interactions and "after" views where the narration needs them), checks stills, and renders with Replix's render engine |
| Download / sizes / teaser | Save dialog; 9:16 and 1:1 and the 15s teaser re-render the prepared film without Claude |
| Share a link | Local share server on your network (`http://<lan-ip>:47321/s/<id>`), private until you allow it |
| Keep it up to date | Watches the project folder; a change to a filmed screen re-transcribes it for review; Approve re-films |

## The skill

`resources/skill/replix-demo-video/` is the Claude Code skill the app hands to Claude Code (copied into the
project's working folder for each job). It is the app-specific, more granular successor of a generic
"create product demo video" skill: separate analyze / film / refresh modes, per-view transcriptions with
`data-target` ids, a film spec with per-scene effects and step-by-step interactions, progress reporting the UI
can show, and cheap still-frame checks before the full render.

## Tests and checks

```bash
npm run typecheck
npm run check:db                                       # migrations + save/load round trip
node --experimental-strip-types e2e/validate.check.mts # Claude output validation/repair
node e2e/jobs.check.mjs --folder <dir> --fake          # jobs inside the app's main process (fake Claude)
node e2e/full-flow.mjs --user-data <dir> [--fake] [--app <packaged binary>]  # the whole flow through the UI, PASS/FAIL per feature (see its header)
```

Testing hooks (`REPLIX_E2E`, `REPLIX_USER_DATA`, `REPLIX_PICK_FOLDER`, `REPLIX_SAVE_DIR`, `REPLIX_CLAUDE_BIN`,
`REPLIX_MODEL`) are listed in ARCHITECTURE.md. `e2e/fake-claude.mjs` stands in for the CLI for fast UI runs.
