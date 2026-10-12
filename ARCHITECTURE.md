# Replix Desktop — architecture

Electron app that turns a local project folder into a product demo video using
the **Claude Code CLI** installed on the user's computer. The UI is the Next.js
prototype in `../src` ported to React + Vite; everything the prototype mocked is
real here.

```
desktop/
  electron.vite.config.ts
  src/
    shared/            types.ts (domain), ipc.ts (IPC contract) — imported by main, preload, renderer
    main/              the backend (Node, Electron main process)
      index.ts         app lifecycle, window, wires the modules below
      db/              node:sqlite database + migrations
      ipc/             ipcMain handlers for every ReplixApi method
      cli.ts           finds `claude` and runs `claude --version`
      files.ts         folder picker/stat, asset import, save dialog, rx-file:// protocol
      share/           local share server (http) for "Share a link"
      watch.ts         "Keep it up to date": watches the project folder
      claude/          runs Claude Code (`claude -p … --output-format stream-json`), the job manager, prompts
      render/          the render engine: Electron offscreen player → frames → ffmpeg; audio (TTS, music, mix); snapshots
    preload/index.ts   exposes window.replix (ReplixApi) via contextBridge
    renderer/          React UI (the ported prototype)
  resources/
    skill/replix-demo-video/   the Claude Code skill shipped with the app (SKILL.md, reference/, player/, scripts/)
    music/                     licensed music beds
  e2e/                 Playwright-for-Electron end-to-end scripts + fake claude for fast runs
```

## Process model

- **Renderer** keeps the prototype's Zustand store (`renderer/src/lib/store.ts`): UI state and pure state transitions
  (scene edits, phases, versions). It is the single writer of project/demo rows: a sync layer diffs the store and
  sends changed rows to `db.save` (debounced). On launch it calls `db.load`.
- **Main** owns everything that touches the machine: the SQLite file, Claude Code processes, the render engine,
  files, the folder watcher and the share server. Long work runs as **jobs** (`jobs.start(kind, input)`), which
  stream `JobEvent`s on `jobs:event`. The renderer applies events to the store at app level (not per page), so
  navigating away never loses a result.
- A job killed by quitting the app is not resumed: on launch, a demo still in `understanding`/`creating` with no
  running job gets an error card with **Try again** (`ChatMessage.card = "error"`, `retry = kind`).

## IPC

Contract: `src/shared/ipc.ts` (`ReplixApi`). Channel for a method is `"<namespace>:<method>"`, e.g.
`ipcRenderer.invoke("jobs:start", kind, input)`. Synchronous helpers (`files.pathFor`, `files.url`) are implemented
in preload without IPC. Never expose `ipcRenderer` itself.

## Database (`<userData>/replix.db`, `node:sqlite`)

`PRAGMA user_version` is the schema version. `db/migrations.ts` is an ordered array of SQL strings; on open, every
migration with index ≥ user_version runs in a transaction and bumps user_version. Add a migration to change the
schema — never edit a shipped one.

```sql
-- 1
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);                 -- JSON values: cli, defaults
CREATE TABLE projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, app_url TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,            -- JSON ProjectRecord.code
  analysis TEXT,                 -- JSON Analysis
  analysis_log TEXT,             -- JSON LogLine[]
  login TEXT NOT NULL,           -- JSON
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE demos (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, named INTEGER NOT NULL, phase TEXT NOT NULL,
  brief TEXT NOT NULL, scenes TEXT NOT NULL, settings TEXT NOT NULL,   -- JSON
  selected_scene_id TEXT, tab TEXT NOT NULL, create_started_at INTEGER,
  needs_update INTEGER NOT NULL DEFAULT 0, version INTEGER, based_on INTEGER, ready INTEGER,
  after_create TEXT, watch TEXT,                                       -- JSON
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE messages (                     -- ids repeat across demos (a duplicated demo copies its chat)
  demo_id TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE, seq INTEGER NOT NULL,
  id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, card TEXT, key TEXT, retry TEXT,
  PRIMARY KEY (demo_id, seq));
CREATE TABLE versions (
  demo_id TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE, number INTEGER NOT NULL,
  name TEXT, scenes TEXT NOT NULL, settings TEXT NOT NULL, format TEXT,
  created_at INTEGER NOT NULL, downloaded_at INTEGER, access TEXT,                      -- NULL = private
  video TEXT, thumb TEXT, duration REAL, protected TEXT, sizes TEXT,
  PRIMARY KEY (demo_id, number));
CREATE TABLE jobs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, project_id TEXT NOT NULL, demo_id TEXT,
  status TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, error TEXT, dir TEXT);
```

Plus indexes `demos(project_id)`, `jobs(status)`. NULL in an optional column = the field is absent on the object
(so `load(save(x))` deep-equals `x`). Jobs still `running` at launch are marked `cancelled`. Check: `npm run check:db`.
`foreign_keys = ON`, `journal_mode = WAL`. `db.save` upserts a demo row and replaces its `messages` and `versions`
rows in one transaction (messages ordered by `seq` = index in `Demo.chat`).

## Files on disk

```
<userData>/
  replix.db
  projects/<projectId>/
    .claude/skills/replix-demo-video/      copied from resources/skill on every job start (app updates win)
    analysis/                               analyze job dir
      job.json  progress.jsonl  claude.log  analysis.json
      views/<viewId>.html                   written by Claude (the transcription)
      views/<viewId>.png                    1280×720 @2x snapshot, written by main
      views/<viewId>.targets.json           measured TargetBox[], written by main
      views/<viewId>.next.html/.next.png    refresh job output, swapped in on Approve
    demos/<demoId>/
      assets/                               imported music, voiceover, subtitles, logo
      v<N>/                                 one dir per version (film or render job)
        job.json  progress.jsonl  claude.log
        film.json                           the render spec (below), written by Claude in a film job
        views/                              per-version view variants Claude made for this film (optional)
        out/video.mp4  out/thumb.jpg  out/video-9x16.mp4  out/video-1x1.mp4
        result.json                         { protected: ProtectedItem[], notes: string }
```

Claude runs with `cwd = <userData>/projects/<projectId>` and `--add-dir <project folder>`; it may only write inside
its cwd (deny rules for the project folder are passed with `--settings`). The user's repo is never modified.

`rx-file://` protocol (privileged: standard, secure, stream, supportFetchAPI) serves local files to the renderer
(`files.url(path)` = `rx-file://local/<absolute path, each segment URL-encoded>`), restricted to `<userData>` and
folders of known projects (symlinks resolved; anything else is 403). Supports Range requests so `<video>` can seek.

Share links (`main/share`): an HTTP server on `0.0.0.0:47321` (random port if taken), started on the first
`share.link`. `http://<LAN IPv4>:<port>/s/<demoId><version base36>` renders the share page; `/s/<id>/video.mp4`
streams the mp4 (Range) only while the version's `access` is `"link"`.

## Claude Code jobs (`main/claude`)

Every job spawns the CLI found by `cli.detect` (override with `REPLIX_CLAUDE_BIN`):

```
claude -p "<prompt>" --output-format stream-json --verbose [--include-partial-messages]
       [--model <m>] --permission-mode acceptEdits --allowedTools <list> --settings '<deny rules>'
       [--add-dir <project folder>] [--json-schema '<schema>']
```

| Job | How | Output |
|---|---|---|
| analyze | `/replix-demo-video analyze analysis/job.json` (skill) | `analysis/analysis.json` + views; progress.jsonl → events |
| plan | prompt + `--json-schema`, no tools | `SceneCore[]` validated against the analysis |
| chat | prompt, streams text, ends with `<ops>[…]</ops>` | reply text (streamed) + `StoryboardOp[]` |
| reimagine / describe | prompt + `--json-schema`, no tools | one scene |
| film | `/replix-demo-video film demos/<d>/v<N>/job.json` (skill) | `film.json`, `out/video.mp4`, `out/thumb.jpg`, `result.json` |
| render | no Claude: render engine on an existing `film.json` (new durations/settings/format) | mp4 |
| refresh | `/replix-demo-video refresh analysis/refresh-job.json` (skill) | `views/<id>.next.html` |

Main validates everything Claude returns (targets exist in the view, durations clamped 3–20, ids unique) before
emitting `done`.

### progress.jsonl

One JSON object per line, appended by the skill's `scripts/progress.mjs` (Claude calls it) and by the render
engine. Main tails the file and turns lines into `JobEvent`s.

```jsonl
{"t":"log","label":"Found 214 files"}                        analyze: a finished step (the previous active one becomes done)
{"t":"active","label":"Transcribing the dashboard"}          any: the step in progress
{"t":"view","id":"dashboard"}                                analyze/refresh: views/<id>.html is written → main snapshots it
{"t":"counts","screens":12,"features":8,"workflows":6}       analyze
{"t":"step","step":"open"}                                   film: open | prepare | narration | music | captions | final
{"t":"scene","index":0,"of":6}                               film/render: filming scene index (0-based)
{"t":"pct","pct":0.42}                                       film/render: overall progress 0–1
```

## The render engine (`main/render`) and its CLI

The same Electron binary runs headless as a CLI when started with `--replix-render` (checked first thing in
`main/index.ts`; render mode uses its own temp userData, no DB, no window, no single-instance lock):

```
<electron> <appPath> --no-sandbox --replix-render snapshot <view.html> <out.png> <out.targets.json>
<electron> <appPath> --no-sandbox --replix-render film <film.json> [--format 9:16] [--out <mp4>] [--thumb <jpg>] [--progress <progress.jsonl>]
<electron> <appPath> --no-sandbox --replix-render frames <film.json> <outDir> <t1,t2,…> [--format 9:16]   # stills, ~2 s
```

`job.json` gives Claude the exact command line in `tools.render` (`renderCommand()`; `--no-sandbox` is added on
Linux). A packaged app has no `<appPath>`: `<binary> --no-sandbox --replix-render …`, and `resources/` is
`process.resourcesPath` (skill and music ship there as extraResources, outside the asar).
Snapshots run in-process (one reused offscreen window at 2×); `renderFilm` runs the CLI as a child
process so the UI stays responsive and the TTS library stays out of the app process. GPU rendering is the default;
`REPLIX_RENDER_SOFTWARE=1` forces software. TTS clips, the voice model (Kokoro-82M q8, ~90 MB, downloaded on first
use) and the click sound are cached in `~/.cache/replix` (per-OS cache dir), shared by app and CLI. Narration that
isn't ready 120 s after the frames finish is skipped with a warning rather than blocking the render.

`film` loads `resources/skill/replix-demo-video/player/player.html` in an offscreen BrowserWindow at the output
size, steps time frame by frame (`window.__film.renderAt(t)`), captures each frame and pipes it into ffmpeg
(30 fps, H.264, yuv420p, faststart). Then audio: narration (TTS per scene, or the uploaded voiceover), music bed
(bundled track or upload), click sound effects, ducking, loudness normalisation; muxed into the mp4. Thumbnail =
frame at the middle of scene 1. Output sizes: 16:9 1920×1080, 9:16 1080×1920, 1:1 1080×1080.

### film.json (render spec, written by Claude in a film job)

```jsonc
{
  "format": "16:9",
  "product": { "name": "Taskly" },
  "views": { "dashboard": "/abs/.../analysis/views/dashboard.html", "task-open": "views/task-open.html" }, // relative = to film.json
  "scenes": [
    {
      "id": "a1b2", "title": "Assign and schedule", "duration": 12, "narration": "Give each task an owner…",
      "view": "dashboard",
      "fx": { "zoom": "gentle", "target": "assignee", "cursor": true, "click": "ring", "highlight": false,
              "callout": true, "calloutText": "Assign in one click", "calloutPos": "auto", "transition": "cut", "speed": 1 },
      // Optional granular actions, times are 0–1 of the scene's action (after speed):
      "steps": [
        { "at": 0.10, "do": "move", "target": "new-task" },
        { "at": 0.35, "do": "click", "target": "new-task" },
        { "at": 0.40, "do": "view", "view": "task-open" },          // swap to another view (state after the click)
        { "at": 0.55, "do": "type", "target": "task-title", "text": "Write launch FAQ" },
        { "at": 0.80, "do": "scroll", "y": 320 }
      ]
    }
  ],
  "captions": { /* the caption fields of VideoSettings */ },
  "brand": { "mode": "none" | "default" | "upload", "name": "Taskly", "logo": "/abs/logo.png" },
  "audio": { "voice": "ava", "speed": 1, "voiceover": null, "music": "soft-focus" | "/abs/track.mp3" | null,
             "musicVolume": 30, "narrationVolume": 80, "duck": true, "sfx": "auto" | "off" }
}
```

Without `steps` a scene plays exactly like the in-app preview: the cursor glides to `fx.target`, clicks at 40% of
the action, zoom eases in on the target, the highlight dims everything else after the click, the callout appears
at 45%, and the scene leaves with `fx.transition`.

### Views (HTML transcriptions)

A view is one self-contained HTML file (inline CSS, no scripts, no external URLs except data: URIs) drawn at
exactly **1280×720** CSS px, transcribing one screen of the real product from its source: same layout, copy, colours
and icons (inline SVG). Every element a scene might point at carries `data-target="<kebab-id>"` and
`data-label="<human label>"` (e.g. `data-label="New task button"`). Sensitive values (real emails, API keys,
tokens) are replaced with sample data and reported in `result.json` → "Before you share".

## The skill (`resources/skill/replix-demo-video`)

```
SKILL.md                 modes: analyze | film | refresh — what Claude does in each, step by step
reference/analysis.md    analysis.json schema and how to pick views
reference/views.md       how to transcribe a view (contract above, pitfalls)
reference/film-spec.md   film.json, everything the player can do (fx, steps), how to verify frames
player/                  player.html + player.js: plays film.json; renderAt(t) for frame capture; Space plays in a browser
scripts/progress.mjs     node scripts/progress.mjs <progress.jsonl> log "Found 214 files"
```

## Testing hooks (environment variables)

| Variable | Effect |
|---|---|
| `REPLIX_E2E=1` | Test mode: no single-instance lock, `app.info().e2e = true` |
| `REPLIX_USER_DATA=<dir>` | Use this userData dir (fresh profile per test run) |
| `REPLIX_PICK_FOLDER=<path>` | `files.pickFolder` returns this folder without a dialog |
| `REPLIX_SAVE_DIR=<dir>` | `files.save` writes into this dir without a dialog |
| `REPLIX_CLAUDE_BIN=<path>` | Use this executable instead of the detected `claude` (e.g. `e2e/fake-claude.mjs`) |
| `REPLIX_MODEL=<alias>` | Pass `--model` to every Claude job |
