# Replix Desktop — architecture

Electron app that turns a local project folder into a product demo video using **Claude Code or Codex CLI**
installed on the user's computer. One thing only: pick a folder, type a prompt, get a demo video, then refine
it with more prompts or option edits. Every message that runs makes a new version.

```
desktop/
  electron.vite.config.ts
  src/
    shared/            types.ts (domain), options.ts (option values, labels, validation), ipc.ts (IPC contract),
                       captions.ts (the caption style resolver: app preview and render)
    main/              the backend (Node, Electron main process)
      index.ts         entry: the render CLI (--replix-render) or the app
      app.ts           app lifecycle, window, wires the modules below
      db/              node:sqlite database + migrations
      ipc/             ipcMain handlers for every ReplixApi method
      cli.ts           finds `claude` and `codex` and runs their `--version`
      updater.ts       app updates (electron-updater, the GitHub releases feed)
      files.ts         folder picker, save dialog, rx-file:// protocol
      claude/          runs Claude Code or Codex (`codex exec --json`) and the job manager
      render/          the render engine: offscreen compositor → frames → ffmpeg; audio (TTS, music, mix)
    preload/index.ts   exposes window.replix (ReplixApi) via contextBridge
    renderer/          React UI
  resources/
    skill/<name>/                      the Claude Code skills shipped with the app, one per style
    render/                            the compositor page, the virtual clock, caption fonts
    music/                             licensed music beds
    voice-samples/                     one clip per voice for the Audio tab's preview (see its LICENSES.md)
    models/                            the Kokoro TTS model, not in git: `npm install` runs scripts/fetch-model.mjs
  e2e/                 Playwright-for-Electron end-to-end flow + fake claude for fast runs
```

## Process model

- **Renderer** keeps the Zustand store (`renderer/src/lib/store.ts`): projects, demos (style, options, pills, chat,
  versions), the CLI and the remembered model and effort. It is the single writer of project/demo rows: `lib/db-sync.ts`
  diffs the store and sends changed rows to `db.save` (debounced). On launch it calls `db.load` (a demo saved
  before `effort` existed gets `high`, one saved before `style` existed is a `walkthrough`; options saved before `fps`
  existed, in the demo, its messages and its versions, get `30`).
- **Style** (`Demo.style`, `STYLES` in `src/shared/options.ts`): `walkthrough` (default; every new demo starts there),
  or `polished`, one skill each. It can change only while the demo has no version and no run in progress
  (`setStyle`); from v1 on it is fixed. A user message sent before v1 records it (`style`); Try again and later
  Sends use the demo's current style.
- **Main** owns everything that touches the machine: the SQLite file, Claude Code processes, the render engine
  and files. Long work runs as **jobs** (`jobs.start(kind, input)`), which stream `JobEvent`s on `jobs:event`.
  The renderer applies events at app level (`lib/jobs.ts`), so navigating away never loses a result.
- Quitting: main first asks the renderer to save what's pending (`db:flush`, answered with `db:flushed`, at most
  2 s), then SIGKILLs the process groups of every Claude Code and render child (`main/children.ts`). A job
  killed that way is not resumed: on launch, a run card with no running job becomes an error card with
  **Try again**; it keeps the steps that finished.
- Stop (the live run card's button, the preview's under "Making v1…", Video › Stop, `⌘.` / `Ctrl+.`) calls
  `jobs.cancel`: the job is aborted (its process groups get SIGTERM, then SIGKILL if they linger); once they are gone
  it sends `stopped` and the run card becomes a stopped card (an `error` message with `stopped: true`) with
  **Try again**. Nothing is saved; the next run makes the same version.

## IPC

Contract: `src/shared/ipc.ts` (`ReplixApi`). Channel for a method is `"<namespace>:<method>"`, e.g.
`ipcRenderer.invoke("jobs:start", kind, input)`. `files.url` is implemented in preload without IPC. Never expose
`ipcRenderer` itself. Links (`target="_blank"`, navigations) leave for the default browser (http(s)/mailto only).

| Method | |
|---|---|
| `cli.detect(agent = "claude")` | the requested CLI (`claude` or `codex`) (`{ version, path }`) or null |
| `cli.models(refresh = false)` | visible Codex models from the installed CLI; transient catalog |
| `db.load()` / `db.save(changes)` | projects, demos, settings `{ cli, codex, agent, model, effort }` |
| `files.pickFolder()` | the project folder: `{ path, name }` or null |
| `files.save({ defaultName, from })` | Download: save dialog that copies a file from `<userData>` |
| `files.reveal(path)` / `files.url(path)` | Show in folder; `rx-file://` URL for `<img>`/`<video>` |
| `jobs.start(kind, input)` / `list` / `onEvent` | `make` and `render` jobs (deleting a demo or project stops its jobs, quitting kills them) |
| `jobs.cancel(runId)` | Stop: aborts that run's job, which ends with a `stopped` event; an unknown runId does nothing |
| `updates.state()` / `check()` / `install()` / `onChange` | the app update (`UpdateSnapshot`), see [Updates](#updates) |

`jobs:start` validates at the trust boundary: kind, ids (`/^[A-Za-z0-9_-]{1,64}$/`), version ≥ 1, the explicit agent, model and effort (Claude uses `MODELS` / `EFFORTS`; Codex uses the current CLI catalog and each model’s supported reasoning levels; nothing else reaches argv), the style (one of `STYLES`: it picks the skill
folder), every option (`checkOptions`), history ≤ 5 prompts, `previous` inside `<userData>`. `jobs:cancel` checks its runId the same way. `db:save` checks row shapes and that every id
is such an id (ids name folders).

## Database (`<userData>/replix.db`, `node:sqlite`)

`PRAGMA user_version` is the schema version. `db/migrations.ts` is an ordered array of SQL strings; on open, every
migration with index ≥ user_version runs in a transaction and bumps user_version. Add a migration to change the
schema — never edit a shipped one. Migration 2 dropped the old app's tables (analysis, storyboard, share, jobs).
Rows are always saved whole and only `project_id` is ever queried, so a row is its JSON object:

```sql
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);       -- JSON values: cli, codex, agent, model, effort
CREATE TABLE projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);         -- JSON Project
CREATE TABLE demos (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  data TEXT NOT NULL);                                                   -- JSON Demo
CREATE INDEX demos_project ON demos(project_id);
```

`load(save(x))` deep-equals `x` (rows in insertion order). A removal in `db.save` also deletes the files, after the
commit: `projects/<projectId>/demos/<demoId>/` for a demo (and the folders its versions' files are in), and
`projects/<projectId>/` for a project, each unless a remaining demo still points into it (Duplicate shares the
original's files). Check: `npm run check:db`.

## Files on disk

```
<userData>/
  replix.db
  projects/<projectId>/                          Claude's cwd; the user's repo is --add-dir, read-only
    .claude/skills/<skill>/                      the job's style's skill, alone: the folder is emptied and copied from
                                                 resources/skill on every job start (app updates win)
    demos/<demoId>/v<N>/                         one folder per version; older ones never change
      job.json  progress.jsonl  claude.log       make job only (reply.txt too, when the skill answers instead)
      index.html                                 the demo: Claude's transcription of the UI + play() script
      options.json                               what it is rendered with (written before Claude runs: the stills use it)
      video.mp4  thumb.jpg  frame.jpg            the mp4; first-caption frame letterboxed (card); its 1280×800 stage (caption preview)
      stills/                                    PNGs Claude rendered to check its work
```

`rx-file://` (privileged: standard, secure, stream, supportFetchAPI) serves files under `<userData>` only on host
`local` (`files.url(path)` = `rx-file://local/<absolute path, each segment URL-encoded>`) through `net.fetch` of the
`file:` URL. Chromium's file loader answers a Range with the bytes but a 200 and no Content-Range/Length, so a
`bytes=a-[b]` request gets a 206 with both (without them `<video>` can't seek). Host `sample` serves bundled
files the Audio tab previews, through the same code: `rx-file://sample/voice/<voice>` →
`resources/voice-samples/<voice>.mp3`, `rx-file://sample/music/<track>` → the track's file in `resources/music`
(`sampleFile` in `render/audio.ts`); an unknown kind or id is a 404. `skill/`, `music/`, `render/`,
`voice-samples/` and `models/` ship as `extraResources` (`build` in `package.json`).

## Jobs (`main/claude`)

| Job | When | What |
|---|---|---|
| `make` | the message has text, the Length pill is yellow, or there is no version yet | fresh Claude Code process writes `v<N>/index.html`, then render |
| `render` | only other pills are yellow | no Claude: the latest `index.html` copied to `v<N>/` and rendered with the new options |

A job's `JobEvent`s: `steps` (the full list), then one of `done` (the version), `error` (its message) or `stopped`
(the user's Stop; a timeout is an `error`). A job stopped by deleting its demo or project, or by quitting, sends none.

A make job installs the skill of `MakeInput.style` (`skillDir(style)` in `main/paths.ts`: `walkthrough` →
`create-product-demo-video`, `polished` → `create-polished-demo-video`),
copies the starting point into `v<N>/index.html` (that skill's `assets/skeleton.html` for v1, the latest version for
v2+), writes `job.json` and runs:

```
claude -p "/<skill folder> <v<N>/job.json>" --output-format stream-json --verbose --no-session-persistence
       --setting-sources project,local --strict-mcp-config --permission-prompts none
       --model <claude-opus-5-5|claude-sonnet-5-5|claude-haiku-5-5> --effort <low|medium|high|xhigh|max>
       --permission-mode acceptEdits --add-dir <project folder> --allowedTools <list> --settings '<deny rules>'
```

Every Send that runs Claude is a new process (no `--resume`). Read/Glob/Grep anywhere; Write/Edit only inside the
cwd (deny rules on the project folder); Bash only `ls`, `wc`, the render CLI and `progress.mjs`. If `index.html`
is unchanged when Claude exits, the run fails: its error is the trimmed `reply.txt` (first 400 characters) when the
skill wrote one, else "Claude Code stopped before it wrote index.html.". Every skill writes `reply` instead of `out`
only when the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate, auto zoom): one or two plain sentences for the user. A style request after v1 gets
"This demo is a <Short name>, and its style can't change. To get a <full name, lower case> of the same flow, start a
new demo and pick <Full name>."; a render option request names the option in the Tools panel.

### job.json

```jsonc
{
  "style": "walkthrough",                                     // walkthrough | polished: the skill running
  "prompt": "Add a closing screen with the pricing page.",   // "" when only Length changed
  "history": ["Show how to build a resume…"],                 // earlier prompts of this demo, ≤ 5, oldest first
  "previous": "/…/demos/<d>/v1/index.html",                  // the latest version; absent for v1
  "out": "/…/demos/<d>/v2/index.html",                       // already holds the starting point
  "reply": "/…/demos/<d>/v2/reply.txt",                      // the skill's answer when it leaves out unchanged
  "length": 30,                                               // target seconds; null = Auto
  "options": { "voice": "ava", "music": "soft-focus", "format": "16:9", "fps": 60, "autoZoom": true, … },   // info only
  "changed": ["length"],
  "repo": "/home/me/my-app",
  "progress": "/…/v2/progress.jsonl",
  "tools": { "progress": "node …/progress.mjs …/progress.jsonl", "timeline": "<render cli> timeline …",
             "frames": "<render cli> frames … …/stills --options …/options.json" }   // Claude appends the times
}
```

### progress.jsonl

One line per step, appended by the skill (`node scripts/progress.mjs <file> "<label>"`) and then by the render
engine. Main tails the file; each line becomes the current step of the run card and the earlier ones are done.

```jsonl
{"t":"step","label":"Finding the screens for this flow"}
{"t":"step","label":"Recording"}
{"t":"step","label":"Adding the voice (Ava)"}
```

## The timeline

The skeleton's engine records what the demo does into `window.__timeline` while `play()` runs (seconds from the
start of `play()`, boxes in stage px of the 1280×800 stage):

```js
{ started: true, duration: 41.2,
  captions: [{ text: "Pick the Classic template.", start: 2.8, end: 6.1 }],     // say() … hush() / next say() / end
  pointer: [{ type: "move", time: 5.0, end: 5.9, box: { x, y, w, h } }, { type: "click", time: 5.98, box }] }
```

The app reads it without Claude (`timeline` command, and pass 1 of every render) and uses it for the voice, the
caption overlay, the caption preview and auto zoom.

## The render engine (`main/render`) and its CLI

The same Electron binary runs headless as a CLI when started with `--replix-render` (checked first thing in
`main/index.ts`; its own temp userData, no DB, no window, no single-instance lock):

```
<electron> <app> --no-sandbox --replix-render video <index.html> [--options options.json] [--out video.mp4] [--progress p.jsonl]
<electron> <app> --no-sandbox --replix-render frames <index.html> <outDir> <t1,t2,…> [--options options.json]
<electron> <app> --no-sandbox --replix-render timeline <index.html>
```

A packaged app has no `<app>`: `<binary> --no-sandbox --replix-render …`, and `resources/` is
`process.resourcesPath`. `video` writes `video.mp4`, `thumb.jpg`, `frame.jpg` and prints
`{"video","thumb","frame","duration","caption"}`; `--options` (an `Options` JSON) carries format, frame rate,
captions, voice, music and zoom (defaults: `DEFAULT_OPTIONS`). The app runs `video` as a child process (the UI
stays responsive, TTS stays out of the app process). The voice model (Kokoro-82M q8, `resources/models`, pinned
and hash-checked by `scripts/fetch-model.mjs`) ships with the app and is never downloaded at runtime. TTS clips
(`kokoro-js` `generate` + `save`, one wav per caption) and the click sound are cached in `$XDG_CACHE_HOME/replix`
(default `~/.cache/replix`; macOS `~/Library/Caches/replix`). ffmpeg is `REPLIX_FFMPEG` or the bundled `ffmpeg-static`.

- **Compositor** (`resources/render/frame.html`): a W×H frame (16:9 1920×1080, 9:16 1080×1920, 1:1 1080×1080); the
  1280×800 stage scaled to fit and centred with black bars, in a same-origin `srcdoc` iframe; auto zoom inside
  the letterbox rect; captions on top in frame coordinates, in the user's style: main resolves it with
  `src/shared/captions.ts` (`k = min(W, H) / 540`, the render's bundled fonts) and passes it to `__frame.setup`.
- **Deterministic time** (`resources/render/clock.js`, inserted as the first script of `index.html`): a virtual
  clock replaces timers, `requestAnimationFrame`, `Date` and `performance.now`, drives every Web Animation's
  `currentTime` (CSS transitions and animations included) and tweens smooth scrolls.
- **Pipeline**: pass 1 plays the page on the virtual clock to the end → timeline; pass 2 steps it frame by frame
  at the options' frame rate (`fps`: 30 or 60, default 60), applies zoom and captions, captures each frame
  (marker row → `paint` bitmap) into ffmpeg (H.264, yuv420p, faststart); one extra clean capture at the first caption → `thumb.jpg` and `frame.jpg`. Audio: one
  Kokoro clip per caption at its start (sped up ≤ 1.35× or trimmed to fit before the next caption; its length is
  read from the wav header), the music bed with ducking under the voice, click sounds; mixed and muxed. Voice is
  normalised to -16 LUFS (measured per render); music to -18 LUFS alone / -22 under the voice from the per-track
  loudness stored in `TRACKS` (`render/audio.ts`; measure again with ebur128 when a track changes).
- Render windows load only local files, data/blob URLs and Google Fonts; the network is otherwise blocked.

## The skills (`resources/skill/<name>`)

One per style: `create-product-demo-video` (walkthrough) and `create-polished-demo-video` (polished).
Each has the same layout and job contract:

```
SKILL.md                 what Claude does with a job.json: map the flow, read the source, write/edit index.html, verify stills
assets/skeleton.html     placeholder shell + token scale + the playback engine that records window.__timeline
scripts/progress.mjs     node scripts/progress.mjs <progress.jsonl> "<label>"
```

Every screen is a transcription of the real UI, read from the source files the prompted flow needs. v2 and later
edit a copy of the latest `index.html`. Captions are `say(text)`; each stays on screen at least 1.2 s + 0.45 s per word, so the Kokoro voice fits at 1× even when Voice is Off.

## Updates

`main/updater.ts` runs electron-updater against the GitHub releases feed (`build.publish` in `package.json`,
baked into `resources/app-update.yml`): 30 s after launch, every 6 h, and on Replix › Check for Updates….
Only a published release counts; CI's drafts are invisible to it. Off in dev, in an unpacked Linux build and
under `REPLIX_E2E` (unless `REPLIX_UPDATE_URL` is set).

- **Windows, AppImage** (`canInstall`): the update downloads in the background; the banner (bottom right)
  offers Restart, disabled while a run is in progress (restarting would kill it). Unclicked, it installs on
  the next quit. Restart goes through `before-quit`, so the store is saved first. The AppImage swaps its
  file, then a detached bash (outside the AppImage's mount) waits for this process to exit and starts the
  new one: started earlier, it would quit on the single-instance lock.
- **macOS** (ad-hoc signed; Squirrel.Mac refuses an update whose signature differs) **and an installed deb**
  (apt owns it, `resources/package-type`): nothing downloads; the banner says the version is out and
  Download opens the releases page.

States: `idle`, `available` (found; downloading where it installs), `ready` (downloaded; stays until the
restart, whatever later checks say), `error` (silent; the command's toast says it). Later hides the banner
for that version.

## Testing hooks (environment variables)

| Variable | Effect |
|---|---|
| `REPLIX_E2E=1` | Test mode: no single-instance lock |
| `REPLIX_USER_DATA=<dir>` | Use this userData dir (fresh profile per test run) |
| `REPLIX_PICK_FOLDER=<path>` | `files.pickFolder` returns this folder without a dialog |
| `REPLIX_SAVE_DIR=<dir>` | `files.save` writes into this dir without a dialog |
| `REPLIX_CLAUDE_BIN=<path>` | Use this executable instead of the detected `claude` (e.g. `e2e/fake-claude.mjs`) |
| `REPLIX_MODEL=<id>` | Overrides the model of every Claude job |
| `REPLIX_FFMPEG=<path>` | Use this ffmpeg instead of the bundled `ffmpeg-static` |
| `REPLIX_UPDATE_URL=<url>` | Packaged app: check this generic feed (a folder served over HTTP with `latest-linux.yml` and the AppImage) instead of GitHub, also under `REPLIX_E2E` |
| `REPLIX_FAKE_LOG=<file>` | fake-claude: append one JSON line per run (argv, model, effort, skill, prompt, job); it takes `/<any create-…-video skill> <job.json>` |
| `REPLIX_FAKE_FAIL_ONCE=<file>` | fake-claude: if the file exists, delete it and exit without writing `index.html` (one failed run) |
| `REPLIX_FAKE_HANG_ONCE=<file>` | fake-claude: if the file exists, delete it and, after the 2nd step, wait until killed (one run to stop) |
| `REPLIX_FAKE_REPLY_ONCE=<file>` | fake-claude: if the file exists, delete it, write `job.reply` and leave `job.out` unchanged (one answered run) |

## Codex jobs

Demos and remembered defaults store an explicit `agent`, `model` and `effort`; arbitrary Codex model names cannot be mistaken for Claude models. Legacy demos infer their agent once during hydration and keep their existing model/effort. The key/value settings table needs no SQL schema migration; old databases default the `codex` setting to null. Run cards snapshot the agent.

The Codex model list is discovered from the installed CLI, never hardcoded. `main/codex-models.ts` starts a short-lived `codex app-server --listen stdio:// -c model_provider="openai"`, sends `initialize`, `initialized`, then paginated `model/list` with `includeHidden:false`. No thread is created. `.model` is the executable model ID; display names, descriptions, supported reasoning levels and defaults come from the response. The provider matches isolated Codex exec. Responses are bounded to 2 MB/20 pages/30 seconds, validated, and the process group is terminated on success or failure.

The main catalog cache lasts 60 seconds and is invalidated by detection or explicit refresh. Renderer catalog data is transient, with loading/error/retry states; it never enters the database. New Codex demos use a supported remembered selection or the CLI default; a blank draft created during loading is filled when discovery finishes. Existing saved models absent from the CLI catalog remain saved and show an unavailable notice. Model changes keep a supported effort or use that model's CLI default. Both menus scroll within the viewport. `jobs:start` validates against the main-process catalog before starting a job. `npm run check:models` covers pagination, differing catalog/executable IDs, defaults, malformed responses, timeout and cleanup. The `catalog` E2E phase covers retry, reasoning differences, invalid selection rejection and persistence isolation.

For Codex, the make job installs an adapted bundled skill into `v<N>/.agents/skills/`, uses that version directory as cwd, and sends explicit skill and job paths over stdin. Its copy replaces Claude-only Read/Write/Bash restrictions with Codex shell/apply_patch instructions. `codex exec --json --ephemeral --ignore-user-config --ignore-rules --skip-git-repo-check --sandbox workspace-write` uses `approval_policy="never"`, disables sandbox network access and excludes both temporary directory roots from writable paths. The source repo is never an `--add-dir`; overlapping source/output folders are rejected. Model and effort are validated by the existing IPC boundary and passed as `--model` and `model_reasoning_effort`. Authentication still uses the user's Codex login. Requires a current CLI supporting these isolation flags.

JSONL `turn.completed` marks success; `turn.failed`, error events and a nonzero exit produce an agent-specific error. Cancellation kills the CLI's process group. Logs are `codex.log` or `claude.log`; rendering still happens in Replix after the agent finishes. `REPLIX_CODEX_BIN` overrides detection, and `REPLIX_CODEX_MODEL` is the real-test model override. `e2e/fake-codex.mjs` shares the deterministic scene generator with fake Claude, emits Codex events, and the `codex` e2e phase covers switching, generation, failure/retry and cancellation.

On macOS, Codex's OS sandbox cannot initialize Electron's Cocoa application. Codex validation commands therefore run `resources/skill/validate.mjs`: it writes a UUID request in the version root and waits for the protected host response. The host serializes requests and accepts only `timeline` or `frames` (1–12 finite times, 0–330 seconds), never paths or shell commands. Requests are at most 2 KB; HTML snapshots at most 8 MB, both read without following symlinks. Checks use the existing render CLI with fixed arguments and trusted options, in a private temporary directory outside Codex's writable workspace. Parallel requests have separate responses. Each check has a two-minute limit; cancellation terminates its process group and the temporary directory is removed after the job. The fake Codex exercises both validation commands in E2E.

Final Codex renders likewise use a protected HTML snapshot and temporary directory. The completed HTML/video/thumb/frame are copied to unique files and atomically renamed into the version, so agent-created destination symlinks cannot redirect host writes. CLI log appends refuse symlinks. Claude's existing execution and rendering path is unchanged. `npm run check:agents` covers the bridge protocol, concurrency, validation bounds, no-follow input reads, symlink-safe publication and cancellation.
