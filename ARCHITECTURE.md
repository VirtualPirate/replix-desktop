# Replix Desktop — architecture

Electron app that turns a local project folder into a product demo video using a coding agent installed on the
user's computer: the **Claude Code CLI** or **Codex** (OpenAI's `codex` CLI). A demo's model decides which one runs. One thing only: pick a folder, type a prompt, get a demo video, then refine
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
      cli.ts           finds `claude` and `codex` and runs `--version`
      updater.ts       app updates (electron-updater, the GitHub releases feed)
      files.ts         folder picker, save dialog, rx-file:// protocol
      music.ts         the user's tracks (music.*)
      styles.ts        the user's styles: a video file read, copied and probed (styles.*); their GC
      claude/          the job manager; runs Claude Code (`claude -p … --output-format stream-json`, run.ts) and
                       Codex (`codex exec --json`, codex.ts)
      render/          the render engine: offscreen compositor → frames → ffmpeg; audio (TTS, music, mix)
    preload/index.ts   exposes window.replix (ReplixApi) via contextBridge
    renderer/          React UI
  resources/
    skill/<name>/                      the skills shipped with the app, one per style (both agents run them), and
                                       write-video-style/, the writer that makes a user style (Claude Code only)
    render/                            the compositor page, the virtual clock, caption fonts
    music/                             licensed music beds
    voice-samples/                     one clip per voice for the Audio tab's preview (see its LICENSES.md)
    models/                            the Kokoro TTS model, not in git: `npm install` runs scripts/fetch-model.mjs
  e2e/                 Playwright-for-Electron end-to-end flow + fake claude and codex for fast runs
```

## Process model

- **Renderer** keeps the Zustand store (`renderer/src/lib/store.ts`): projects, demos (style, options, pills, chat,
  versions), the agents' CLIs (`cli`: Claude Code, `codex`), the remembered model and effort, the default track
  (`defaultMusic`), the starred styles (`favoriteStyles`), the user's tracks (`tracks`, from `music.list`; `imports`: files being added or failed, not
  saved; `framePicked`: demos whose Frame was picked, for the preview's sample still, not saved), the user's styles
  (`userStyles`, from `styles.list`; main writes them, the store mirrors their jobs' events) and the style browser's
  open state (`styleBrowser`, not saved: the browser is mounted at app level so a toast can open it). It is the single writer of project/demo rows: `lib/db-sync.ts`
  diffs the store and sends changed rows to `db.save` (debounced). On launch it calls `db.load` (a demo saved
  before `effort` existed gets `high`, one saved before `style` existed is a `walkthrough`; options saved before `fps`
  existed, in the demo, its messages and its versions, get `30`).
- **Style** (`Demo.style`, `STYLES` in `src/shared/options.ts`): `polished` (default; every new demo starts there),
  `walkthrough`, `launch`, `spotlight`, `neon`, `airy`, `aurora`, `halo`, `kinetic` or `sky` (`BuiltinStyle`), one skill each, or a **user style**
  (`UserStyleId`, `s-<uuid>`; `USER_STYLE`, `isUserStyle`). It can change only while the demo has no version and no run in progress
  (`setStyle`); from v1 on it is fixed. A user message sent before v1 records it (`style`); Try again and later
  Sends use the demo's current style.
- **Reference videos** (`reference` on a `STYLES` entry: `title`, `by`, `seconds` and `youtube`, the video id; launch,
  airy, aurora, halo, kinetic and sky have one, the video in their skill's `assets/REFERENCE.md`): the style browser shows
  its length on the style's card and an "Inspired by" row in the detail column, which plays it inside the dialog.
  Nothing is bundled: the renderer loads two outside hosts for it, both named in the CSP (`src/renderer/index.html`):
  YouTube's embed in an iframe (`https://www.youtube-nocookie.com`, `frame-src`) and the video's thumbnail
  (`https://i.ytimg.com`, `img-src`). YouTube refuses an embed with no `Referer` (error 153) and a page loaded from
  `file://` sends none, so main adds `Referer: https://app.replix.desktop/` to every request to the embed's host
  (`app.ts`, `webRequest.onBeforeSendHeaders`). The player is driven without YouTube's script: the renderer posts
  `listening` to the iframe and reads its `onReady` and `onError` messages. Offline the row is text only and the
  player says it couldn't play. A user style has no `reference`: its detail column is its own (A4, below), not the theater.
- **User styles** (`UserStyle` in `src/shared/types.ts`; design: `design/style-from-video`): in the style browser
  (`components/workspace/style-picker.tsx`) the user picks or drops a video file (mp4, mov, webm, m4v; 3 s to 2:00),
  names it and picks a version to try it on; `styles.create` copies it into `<userData>/styles/<id>/` and a `style` job
  (below) makes pass 1: Claude Code with the writer skill reads the video frame by frame, builds a demo-style skill
  and a test film on that version's screens, which main renders. The style is then picked like a built-in one (its
  skill: `skillDir`); "What's off?" makes the next pass (a refine), only the latest is kept. Its row says how a pass
  is going (`run`: `making`, `failed` or `stopped`, its steps and error); main turns a `making` run into `stopped` at
  launch (no job survives a quit). The browser lists them under **Yours** (any state, newest first, then the add
  tile); All, the purposes, the Style menu, the search and every count of styles take the ready ones (`styleReady`:
  a finished pass and no run). While one is being made and the browser is closed, a sticky toast says so ("Making
  “<name>” · about N min", Show opens the browser on it); its end is a toast too (ready or failed; none for a stop).
  A deleted one is "Deleted style" wherever a demo still names it, and its files stay while a demo row does (GC below).
  Codex can't make one (the writer runs many subagents at once).
- **Frame** (`Options.frame`, `FRAMES` and `DEFAULT_FRAME` in `src/shared/options.ts`): the chrome around the app in
  the video, `none`, `browser`, `window` or `laptop`. Optional, so options saved before frames stay valid: read it
  with `frameOf` (missing: the style's default, `browser` for polished, `none` for every other style). A new demo
  starts on its style's default and `setStyle` resets it. A user style's skill draws no frame: its default is `none`
  and, like an `OWN_CAMERA` style, it has no Frame section and no sample still (`drawsFrame` in `tools-panel.tsx`). The laptop is off in 9:16 (`frameFits`): an edit that
  leaves it there switches to the style's default and turns the Frame pill yellow. Like `length` it changes the page:
  only the walkthrough and polished skills draw it (their `assets/frames/`); the eight styles in `OWN_CAMERA`
  (`components/workspace/tools-panel.tsx`) own their stage and ignore it. It is picked in Tools › Video › Frame, the
  tab's last section (four cards, the laptop `aria-disabled` in 9:16), which an `OWN_CAMERA` style doesn't have.
  Before v1, once a frame was picked (`framePicked`) and while v1 isn't being made, the preview shows a sample still
  of it in the demo's style (`frame-sample.tsx`), never for an `OWN_CAMERA` style. Its pill is the composer's last
  (`OPTION_KEYS`: voice, music, captions, length, format, fps, autoZoom, frame); a message sent before frames has no
  Frame pill. A Send carries the resolved frame (`frameOf`), and Try again on a message sent before frames sends the
  demo's, so every job's options have one.
- **Agent and model** (`agentModels` and `AGENTS` in `src/shared/options.ts`): every model has an `agent`, Claude Code
  (`CLAUDE_MODELS`: Fable 5.1, Opus, Sonnet, Haiku 5.5; it can't list its models) or Codex: the models its CLI lists
  (`Cli.models`, from `codex debug models` at detect: `visibility: "list"`, by `priority`), or GPT-6-Astra,
  GPT-5.6-Sol/Terra/Luna for a Codex that can't say. A model not in `CLAUDE_MODELS` is Codex's (`modelAgent`). The
  model menu next to Send has a Claude Code | Codex switch that only picks which list shows (it opens on the current
  model's agent); a row sets the demo's model, so a demo can switch agents between versions. New demos start on the
  remembered model if its agent is installed, else on Opus 5.5 when Claude Code is, else on GPT-6-Astra (Codex's
  first model if it doesn't list it). Those two (`recommendedModel`) carry the menu's Recommended tag. App pages need
  at least one agent (setup).
- **Main** owns everything that touches the machine: the SQLite file, the agents' processes, the render engine
  and files. Long work runs as **jobs** (`jobs.start(kind, input)`), which stream `JobEvent`s on `jobs:event`.
  The renderer applies events at app level (`lib/jobs.ts`), so navigating away never loses a result.
- Quitting: main first asks the renderer to save what's pending (`db:flush`, answered with `db:flushed`, at most
  2 s), then SIGKILLs the process groups of every agent and render child (`main/children.ts`). A job
  killed that way is not resumed: on launch, a run card with no running job becomes an error card with
  **Try again**; it keeps the steps that finished.
- Stop (the live run card's button, the preview's under "Making v1…", Video › Stop, `⌘.` / `Ctrl+.`) calls
  `jobs.cancel`: the job is aborted (its process groups get SIGTERM, then SIGKILL if they linger); once they are gone
  it sends `stopped` and the run card becomes a stopped card (an `error` message with `stopped: true`) with
  **Try again**. Nothing is saved; the next run makes the same version.
- Export… (the preview header's button, Video › Export…) opens a dialog for the latest version: HD saves its mp4
  (`files.save`); 4K asks where first (`files.pickSave`), then runs an `export` job, followed by an **export card**
  (`role: "export"`, appended at the end of the chat: `running` with the render's steps and Stop, then `saved`,
  `stopped` or `error`, the last two with **Try again**, which asks where again and adds a new card). It is not a
  run: `lastCard`/`pendingRun` skip it, so it never turns Send off or blocks a run. A running export card with no
  job on launch, or in a duplicate, becomes an error: "Exporting v<N> in 4K was interrupted." A 4K made once is
  kept (`v<N>/4k/`): the dialog shows it Ready, and it saves like HD.

## IPC

Contract: `src/shared/ipc.ts` (`ReplixApi`). Channel for a method is `"<namespace>:<method>"`, e.g.
`ipcRenderer.invoke("jobs:start", kind, input)`. `files.url`, `files.pathOf` and `e2e` are implemented in preload without IPC. Never expose
`ipcRenderer` itself. Links (`target="_blank"`, navigations) leave for the default browser (http(s)/mailto only).

| Method | |
|---|---|
| `cli.detect()` | `{ claude, codex }`: each agent's CLI (`{ version, path }`, Codex's with `models` when `codex debug models` answers) or null, looked up in parallel (Windows: by PATHEXT; a `.cmd` shim runs through cmd.exe). Also run at every launch once an agent is saved: what it finds is saved, a miss keeps the saved one |
| `db.load()` / `db.save(changes)` | projects, demos, settings `{ cli, codex, model, effort, defaultMusic, favoriteStyles }` |
| `files.pickFolder()` | the project folder: `{ path, name }` or null |
| `files.save({ defaultName, from })` | Export… › HD (and a 4K made earlier): save dialog that copies a file from `<userData>`. With `VERIFY_EMAIL_TO_DOWNLOAD` on and no verified email it throws `Verify your email to download.` (a backstop: the renderer's Export… opens the verify dialog first) |
| `files.pickSave({ defaultName })` | Export… › 4K: the save dialog only (Downloads by default), the picked path or null. Main remembers each path it returns; `jobs:start` takes an export's `to` only if remembered, once. The same verify backstop as `files.save` |
| `files.exportInfo({ video, html })` | the Export… dialog's sizes: `{ hdBytes, fourK }`, the version's mp4 and its kept `4k/video.mp4` (`{ path, bytes }` or null); both paths under `<userData>` |
| `files.reveal(path)` / `files.url(path)` | Show in folder; `rx-file://` URL for `<img>`/`<video>` |
| `files.addImage({ projectId, demoId, type, data })` | an image dropped on (or pasted into) the chat, saved to the demo's `images/`; returns its path |
| `files.pathOf(file)` | a dropped `File`'s absolute path (`webUtils.getPathForFile`, synchronous; `""` when it has none): a video dropped on the style form |
| `music.list()` | the user's tracks (`UserTrack`), removed ones too (a demo may still pick one), in the order added |
| `music.add({ name, data })` | a picked or dropped file (`name`: its file name, ≤ 255 characters, extension mp3, wav, m4a, ogg or flac in any case; `data` ≤ 200 MB) copied to `<userData>/music/<id>.<ext>` (`id` = `u-` + a UUID), then one async ffmpeg run reads its `Duration:` and ebur128 integrated loudness. A bad extension, an ffmpeg failure, no duration or a silent file (≤ -70 LUFS) deletes the copy and throws `Couldn't read this file. Use an MP3, WAV, M4A, OGG or FLAC file.`; returns the new `UserTrack` |
| `music.rename(id, name)` | trimmed, 1–120 characters, else `Invalid name`; returns the `UserTrack` |
| `music.remove(id)` | marks it `removed`, then the music GC (below) |
| `styles.list()` | the user's styles (`UserStyle`), removed ones too (a demo may still use one), in the order made |
| `styles.pickVideo()` | an open dialog (filters: mp4, mov, webm, m4v; `REPLIX_PICK_VIDEO` answers it in tests): `styles.probe` of the picked file, or null |
| `styles.probe(path)` | a regular file with one of those extensions that `ffmpeg -i` reads with a duration and a video stream (there is no ffprobe): `VideoInfo { path, name, duration, width, height, fps, poster }`, `poster` a 320-wide JPEG data URL of a still at a third. Else throws `Couldn't read that file as a video. Use an mp4, mov or webm.` |
| `styles.create({ path, label, short, description, tryOn })` | `label` 1–40, `short` 1–16, `description` ≤ 160 characters (trimmed, else `Invalid name` / `Invalid description`); `tryOn` a version's `index.html` under `<userData>` with its `options` and `title` ("Invite a teammate v3"). Probes again: over 120 s throws `This video is M:SS. Use one up to 2:00, or trim it to the part you like first.`, under 3 s `This video is too short. Use one of at least 3 seconds.`. Copies the file to `styles/<id>/reference.<ext>` (`id` = `s-` + a UUID), writes a 640-wide `poster.jpg`, puts the row (`pass: 0`, `run: null`) and returns it |
| `styles.rename(id, { label, short })` | the same lengths, trimmed, else `Invalid name`; returns the row |
| `styles.remove(id)` | ends its job (no event), marks it `removed`, then the style GC (below) |
| `verify.status()` / `send(email)` / `check(email)` | Verify email to download (`VERIFY_EMAIL_TO_DOWNLOAD` in `src/shared/options.ts`; `main/verify.ts`, the renderer's dialog `components/workspace/verify-email.tsx`, which Export…'s Save… opens (HD, a made 4K or a new 4K: the save goes on once verified) and Settings › Account (`app/settings/account/page.tsx`) opens too: Verify email, Change email). Main calls the backend at `REPLIX_API_URL` (default `https://api.replix.pro`), 10 s timeout. `status`: this computer's verified email or null (the renderer asks once). `send`: `POST /api/email-verification` `{ email }` (a magic link); throws the dialog's line: offline/timeout, 400 (bad address), 429 (`Too many tries. Try again in …`, from `details.retryAfterSeconds`), else send failed. `check`: `GET /api/email-verification?email=`, its `data.verified`, false on any failure; true saves the email (settings key `verifiedEmail`). `email`: a string ≤ 254 characters, trimmed and lower-cased by main |
| `jobs.start(kind, input)` / `list` / `onEvent` | `make`, `render`, `export` and `style` jobs (deleting a demo or project stops its jobs, deleting a style its job, quitting kills them) |
| `jobs.cancel(runId)` | Stop: aborts that run's (or export card's) job, which ends with a `stopped` event; an unknown runId does nothing |
| `updates.state()` / `check()` / `install()` / `onChange` | the app update (`UpdateSnapshot`), see [Updates](#updates) |

`jobs:start` validates at the trust boundary: kind, ids (`/^[A-Za-z0-9_-]{1,64}$/`), version ≥ 1, the model (a plain id,
`/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/`: Codex's list comes from its CLI) and effort (one of `EFFORTS` in
`src/shared/options.ts`); nothing else reaches argv; `modelAgent` picks the runner), the style (one of `STYLES`: it picks the skill
folder; a user style needs its row, removed or not, with `pass ≥ 1` and its skill folder, else `This style was deleted. Pick another style.`), every option (`checkOptions`), history ≤ 5 prompts, `previous`, every `images` path and an export's `html` inside `<userData>`,
an export's `to` one that `files.pickSave` returned (once). `files:addImage` checks the ids
and that `type` is one of `IMAGE_TYPES` (png, jpeg, gif, webp: it picks the extension). `jobs:cancel` checks its runId the same way. `db:save` checks row shapes, that every id
is such an id (ids name folders) and that settings keys are `cli`, `codex`, `model`, `effort`, `defaultMusic` (null or
a valid `music` option) or `favoriteStyles` (an array of `STYLES` ids or user style ids by shape, `USER_STYLE` =
`/^s-[A-Za-z0-9-]{1,64}$/`, each once). A `music` option is a `TRACKS` id or a user track's id, `/^u-[A-Za-z0-9-]{1,64}$/` (shape only:
the render CLI can't see the library). `jobs:start` also needs a user track's row and its file (removed from the
library is fine), else it throws `This track was removed from your music. Pick another in Audio.`. `music:rename` and
`music:remove` check the id's shape. A `style` job's input (`StyleInput { styleId, runId, pass, prompt }`): the id's
shape, the row exists and isn't removed, `pass` is the row's `pass + 1` (a retry sends the same pass again), `prompt` a
string ≤ 2000 characters, no other job on that style (`This style is already being made.`) and Claude Code found
(`Making a style needs Claude Code.`); main reads everything else from the row. `styles:create` checks the path is
absolute, `tryOn.html` is an existing file under `<userData>`, its options (`checkOptions`) and the text lengths;
`styles:rename` and `styles:remove` the id's shape.

## Database (`<userData>/replix.db`, `node:sqlite`)

`PRAGMA user_version` is the schema version. `db/migrations.ts` is an ordered array of SQL strings; on open, every
migration with index ≥ user_version runs in a transaction and bumps user_version. Add a migration to change the
schema — never edit a shipped one. Migration 2 dropped the old app's tables (analysis, storyboard, share, jobs);
migration 3 added `music`; migration 4 set `options.frame` to `browser` on walkthrough and polished demos with a
version and no frame (one saved before `style` existed is a walkthrough), the bar their pages were made with; their
messages' and versions' options keep none; migration 5 added `styles`.
Rows are always saved whole and only `project_id` is ever queried, so a row is its JSON object:

```sql
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);       -- JSON values: cli (Claude Code), codex, model, effort, defaultMusic, favoriteStyles; verifiedEmail (main writes it: verify.check; not in db.load, refused by db.save)
CREATE TABLE projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);         -- JSON Project
CREATE TABLE demos (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  data TEXT NOT NULL);                                                   -- JSON Demo
CREATE INDEX demos_project ON demos(project_id);
CREATE TABLE music (id TEXT PRIMARY KEY, data TEXT NOT NULL);             -- JSON UserTrack: main writes these (music:*), never db.save
CREATE TABLE styles (id TEXT PRIMARY KEY, data TEXT NOT NULL);            -- JSON UserStyle: main writes these (styles:*, style jobs), never db.save
```

`load(save(x))` deep-equals `x` (rows in insertion order). A removal in `db.save` also deletes the files, after the
commit: `projects/<projectId>/demos/<demoId>/` for a demo (and the folders its versions' files are in), and
`projects/<projectId>/` for a project, each unless a remaining demo still points into it (Duplicate shares the
original's files). Check: `npm run check:db`.

`favoriteStyles` are the styles starred in the style browser (none: `[]`); they head the composer's Style menu.
Deleting a user style drops its star.

**Style GC** (`gcStyles` in `main/styles.ts`, `dropUnusedStyles` in `db/index.ts`): a removed style no demo row's
`style` names loses its row and its folder (`styles/<id>/`), after `styles.remove` and once at launch. A deleted
demo frees a removed style's folder only at the next launch.

`defaultMusic` is the track new demos start with (Music page › Make default); null, or a removed track, means
`DEFAULT_OPTIONS.music` (Advertising marketing); removing the default track sets it to null. **Music GC** (`main/music.ts`): a
removed track no demo row's `options.music` picks loses its row and its file, after `music.remove` and once at
launch. A demo that picks another track frees a removed one's file only at the next launch; a chat message can still
name a collected track (Try again), and `jobs:start` then refuses it.

## Files on disk

```
<userData>/
  replix.db
  music/<id>.<ext>                               the user's tracks (music.add); the Music page and the Audio tab preview
                                                 them through rx-file://local, Show in Folder reveals them
  styles/<id>/                                   a user style; the style job's cwd (Claude Code writes only here)
    reference.<ext>  poster.jpg                  the user's video, copied (styles.create), and a 640-wide still at a third (its picture)
    .claude/skills/write-video-style/            the writer skill, copied on every job start
    ref/                                         the writer's prep, kept across passes: frames/, sheets/, scenes.txt, energy.txt,
                                                 audio.txt, outline.md, reports/ (one per analyst)
    pass<N>/                                     one per pass; older ones are deleted when pass N finishes (and the latest when
                                                 a retry of the next one starts it again: it is emptied)
      job.json  progress.jsonl  claude.log       the style job's
      skill/create-custom-demo-video/            the generated skill (SKILL.md, assets/skeleton.html, scripts/progress.mjs):
                                                 skillDir(<id>) for the row's pass; every user style's has this folder name
      style.json                                 { description, purpose, bestFor, length, ownCamera }
      proof/index.html (+ assets/)               the test film on the try-on version's screens
      proof/video.mp4  thumb.jpg  frame.jpg      main's render of it ("Your screens" in the browser; its own
                                                 progress.jsonl, not tailed)
  projects/<projectId>/                          Claude Code's cwd; the user's repo is read-only (--add-dir with deny rules)
    .claude/skills/<skill>/                      Claude Code's copy of the job's style's skill, alone: the folder is emptied
                                                 and copied from resources/skill on every job start (app updates win); a
                                                 job start also removes everything in .claude/ but skills/ (settings,
                                                 subagents, commands, rules) and .codex/ an earlier run left. CLAUDE.md and
                                                 AGENTS.md are never loaded (CLAUDE_CODE_DISABLE_CLAUDE_MDS=1, project_doc_max_bytes=0)
    demos/<demoId>/images/<uuid>.<ext>           reference images dropped on the chat; a message sends them with its prompt
    demos/<demoId>/v<N>/                         one folder per version; older ones never change
      job.json  progress.jsonl                   make job only (reply.txt too, when the skill answers instead)
      claude.log | codex.log                     make job: the agent's raw output (stream-json / JSONL) and stderr
      index.html                                 the demo: the agent's transcription of the UI + play() script
      assets/<name>-<hash>.<ext>                 the repo's images the page shows (`tools.image`; Codex: work/assets/,
                                                 copied out with the page); a new version starts with the latest one's,
                                                 a v1 with its skeleton's (the skill's assets/assets/: sky's sk-sky.jpg)
      options.json                               what it is rendered with (written before the agent runs: the stills use it)
      video.mp4  thumb.jpg  frame.jpg            the mp4; first-caption frame letterboxed (card); its 1280×800 stage (caption preview)
      stills/                                    PNGs the agent rendered to check its work
      4k/video.mp4                               Export… › 4K's render (with its options.json, thumb.jpg, frame.jpg, progress.jsonl),
                                                 made by the version's first export, copied by the later ones; without
                                                 a whole video.mp4 the folder is removed before and after a render
                                                 (a Stop or a quit leaves its temp folder there)
      work/                                      Codex job only, while it runs: Codex's cwd and all it can write (out,
                                                 reply.txt, its progress.jsonl, .agents/skills/<skill>/ the way Codex
                                                 finds project skills, checks/ requests); removed when the job ends
      checks/                                    Codex job only, while it runs: Replix's answers to its checks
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
| `make` | the message has text, the Length or Frame pill is yellow, or there is no version yet (`runKind` in `src/shared/options.ts`) | fresh Claude Code or Codex process (the model's agent) writes `v<N>/index.html`, then render |
| `render` | only other pills are yellow | no agent: the latest `index.html` and its `assets/` copied to `v<N>/` and rendered with the new options |
| `export` | Export… › 4K | the version's `index.html` rendered at twice its size into `v<N>/4k/` (once per version), copied to the picked file |
| `style` | Make style, What's off? (a refine), Try again in the style browser | Claude Code with the writer skill builds `styles/<id>/pass<N>/`, then its proof is rendered |

A job's `JobEvent`s: `steps` (the full list), then one of `done` (make and render: the version), `exported` (export:
the saved file), `styled` (style: the row as saved), `error` (its message) or `stopped` (the user's Stop; a timeout is
an `error`: 60 minutes for make, 30 for render, 90 for export, 180 for style). A job stopped by deleting its demo,
project or style, or by quitting, sends none. A style job's `JobInfo` has `projectId: ""`, `demoId` = the style's id
and `version` = the pass; main updates the row (run state, steps, error) before it sends each event.

A make job installs the skill of `MakeInput.style` (`skillDir(style)` in `main/paths.ts`: `walkthrough` →
`create-product-demo-video`, `polished` → `create-polished-demo-video`, `launch` → `create-launch-demo-video`,
`spotlight` → `create-spotlight-demo-video`, `neon` → `create-neon-demo-video`, `airy` → `create-airy-demo-video`,
`aurora` → `create-aurora-demo-video`, `halo` → `create-halo-demo-video`, `kinetic` → `create-kinetic-demo-video`, `sky` → `create-sky-demo-video`),
copies the starting point into `v<N>/index.html` (that skill's `assets/skeleton.html` and the images in its
`assets/assets/` for v1, the latest version and its `assets/` for v2+), writes `job.json` and runs the model's agent. A Claude model:

```
claude -p "/<skill folder> <v<N>/job.json>" --output-format stream-json --verbose --no-session-persistence
       --setting-sources project,local --strict-mcp-config --permission-prompts none
       --model <claude-opus-5-5|claude-sonnet-5-5|claude-haiku-5-5> --effort <low|medium|high|xhigh|max>
       --permission-mode acceptEdits --add-dir <project folder> --allowedTools <list> --settings '<deny rules>'
```

Read/Glob/Grep anywhere; Write/Edit only inside the cwd (deny rules on the project folder); Bash only `ls`, `wc`, the
render CLI, `progress.mjs` and `tools.image` (its rule is the whole prefix: `resources/skill/image.mjs`, the repo and
the version's `assets/`). Env `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`: no CLAUDE.md or rules from anywhere. A Codex
model (prompt on stdin):

```
codex exec --json --skip-git-repo-check --ephemeral --ignore-user-config --ignore-rules
           --disable hooks --disable apps --disable plugins --disable remote_plugin --disable browser_use
           --disable browser_use_external --disable computer_use --disable tool_suggest --disable skill_mcp_dependency_install
           [-c <sign-in and provider keys of $CODEX_HOME/config.toml>]
           -c skills.bundled.enabled=false -c 'skills.config=[{path="<each user SKILL.md>",enabled=false}, …]'
           -c project_doc_max_bytes=0 -c developer_instructions="<ignore AGENTS.md: a Replix job>"
           -s workspace-write -c sandbox_workspace_write.exclude_slash_tmp=true -c sandbox_workspace_write.exclude_tmpdir_env_var=true
           -c approval_policy="never" -C <v<N>/work>
           -m <a model its debug models lists> -c model_reasoning_effort="<low|medium|high|xhigh|max>" -
stdin: [$<skill folder>](<v<N>/work>/.agents/skills/<skill folder>/SKILL.md) <v<N>/job.json>
```

The linked mention picks Replix's copy even when the user has a skill of the same name (`$name` alone is ambiguous
then); a space in the path is fine, `<path>` or a relative path isn't (Codex 0.163). The user's config, rules and hooks
are left out, except what sign-in and the model provider need: `cli_auth_credentials_store`, `forced_login_method`,
`forced_chatgpt_workspace_id`, `model_provider`, `openai_base_url` and `[model_providers.*]` are carried over as `-c`
(one-line values; auth itself is `$CODEX_HOME/auth.json` or the keyring). No AGENTS.md from its cwd
(`project_doc_max_bytes=0`), so a run can't leave instructions for the next; Codex has no switch for
`$CODEX_HOME/AGENTS.md`, so a developer instruction says to ignore it. So is everything from the user's account or setup: apps/connectors (`codex_apps`, the only MCP server left
once config is ignored), plugins and their skills, browser and computer use, install suggestions, Codex's bundled
skills, and the user's own skills: Codex has no switch for a whole skill root, so the runner walks `$CODEX_HOME/skills`
and `~/.agents/skills` as Codex does (symlinks followed, hidden folders skipped) and disables every `SKILL.md` by path.
The job sees one skill, `work/.agents/skills/<skill>`. Still on (Codex's own tools, not user extras): web
search (`web.run`) and image generation, the goal tools, and the MCP resource tools (`list_mcp_resources`, …), which
have no server behind them now. **Security:** Claude Code runs with a Bash allowlist; Codex has no per-command allowlist, so its boundary is
the sandbox: `workspace-write` rooted at `v<N>/work` reads anywhere (the user's repo) but writes only there (not
the temp dirs, where a repo could live; `.agents/` and `.codex/` there stay read-only), with the network off. The user's repo is never `--add-dir` (that would make it writable) and the
sandbox is never `danger-full-access`. Codex's shell can make links and FIFOs where it writes, so nothing Replix writes
after it starts lives in `work/`: Replix reads `out` and `reply` from there as plain files only (`O_NOFOLLOW`,
non-blocking, size-capped; a link or FIFO counts as no page), copies the page to `v<N>/index.html` and the images in
`work/assets/` (the same way: image names and types only, ≤ 10 MB each, ≤ 100) to `v<N>/assets/`, and renders that.
On macOS that sandbox (Seatbelt) also keeps the render CLI from starting: Electron aborts (exit 134; denied
`mach-lookup` of `com.apple.windowserver.active` and the CoreServices daemons). So a Codex job's `timeline` and
`frames` run `resources/skill/check.mjs` (node, works there), which asks Replix to run them (`main/claude/checks.ts`):
it writes `{"tool","args"}` to `work/checks/<uuid>.json` and waits (up to 11 minutes) for `v<N>/checks/<uuid>.json`,
`{"code","stdout","stderr"}`, then prints that and exits with the code. Replix polls every 200 ms and answers one
request at a time: `timeline` takes no arguments, `frames` one list of up to 30 times; anything else gets exit code 2
and a usage line. It copies `out` (and its `assets/`) to `v<N>/`, runs the render CLI on that (stills into `v<N>/stills`, the
user's options) and answers with what it printed, the same output Claude Code gets. A check is stopped after 10 minutes,
and when the run ends. `work/` and `checks/` are removed when the job ends.
Codex's `--json` events: `thread.started`, `turn.started`, `item.started`/`item.completed` (`agent_message`,
`command_execution`, …), then `turn.completed` (success) or `turn.failed` (`error.message`); `error` events can be
transient (more events follow), so a failure's message comes from the last error, else the end of stderr.

Every Send that runs an agent is a new process (no `--resume`, no Codex session kept). If `index.html` is unchanged
when the agent exits, the run fails: its error is the trimmed `reply.txt` (first 400 characters) when the skill wrote
one, else "Claude Code stopped before it wrote index.html." (or "Codex stopped …"). Every skill writes `reply` instead of `out`
only when the prompt asks only for something the page must not do (another style, or a render option: voice, music,
captions, format, frame rate, auto zoom; walkthrough and polished: another frame too, which only `options.frame`
sets): one or two plain sentences for the user. A style request after v1 gets "This demo is a <its name>, and its
style can't change. For another style, start a new demo and pick that style." (launch, spotlight and neon name the
styles to pick instead); a render option request names the option in the Tools panel, a frame request
Tools › Video › Frame.

### The style job

1. Empties `pass<N>/` (a retry starts it clean; `ref/` is outside it and kept) and, for a refine, copies the previous
   pass's `skill/` and `proof/` into it. A reference that `styles.probe` can no longer read fails it at the step
   `Cutting the video into frames` with `Couldn't read <name>. Choose another copy.`.
2. Installs the writer skill (`resources/skill/write-video-style`) into `styles/<id>/.claude/skills/` and writes
   `pass<N>/job.json` (below).
3. Runs Claude Code: model `claude-opus-5-5`, effort `high`, cwd the style's folder, prompt `/write-video-style
   <job.json>`, no `--add-dir` and no deny rules (`RunOptions.folder` left out: Write/Edit stay in the cwd by
   acceptEdits' rules), Bash only `ls`, `wc`, the render CLI and the whole prefixes `tools.progress`, `tools.prep`,
   `tools.compose`.
4. Its steps: the writer's progress lines, `Cutting the video into frames`, `Reading the video` (detail `k of n` as
   each analyst returns: a line with the last step's label replaces its `detail`), `Building the engine`, `Trying it on
   your screens`.
5. Then: `skill/create-custom-demo-video/{SKILL.md,assets/skeleton.html,scripts/progress.mjs}`, a valid `style.json`
   (`purpose` one of Walkthrough, Launch, Explainer; lengths clamped) and `proof/index.html` must exist, else the error
   is `Claude Code stopped before the style was finished.`. The proof is rendered (the try-on options at 30 fps) into
   `proof/video.mp4`; the row gets `pass = N`, `proof`, style.json's fields (`description` only if the user left it
   empty) and `run: null`; the other `pass*` folders are deleted; `styled` is sent.

```jsonc
{
  "id": "s-…", "pass": 2, "name": "Split-screen editorial launch", "short": "Editorial",
  "description": "",                          // "" = the skill writes one
  "prompt": "Headlines build slower than the reference.",   // "" for pass 1
  "reference": "<styleDir>/reference.mp4",
  "ref": "<styleDir>/ref",                    // prep output; reports/ inside; kept across passes
  "out": "<styleDir>/pass2",                  // skill/, style.json, proof/ go here
  "previous": "<styleDir>/pass1",             // absent for pass 1
  "tryOn": { "html": "/…/demos/<d>/v3/index.html", "title": "Invite a teammate v3" },
  "templates": ["<resources>/skill/create-product-demo-video", …every built-in style's skill],
  "progress": "<styleDir>/pass2/progress.jsonl",
  "tools": {
    "progress": "node <writer>/scripts/progress.mjs <progress>",            // + "<label>" ["<detail>"]
    "prep":     "node <writer>/scripts/prep.mjs <ffmpeg> <reference> <ref>",
    "compose":  "node <writer>/scripts/compose.mjs <out>/proof",            // + <skeleton> <page> <play.js>
    "timeline": "<render cli> timeline", "frames": "<render cli> frames", "video": "<render cli> video"
  }
}
```

A make job with a user style installs `skillDir(<id>)` (its latest pass's `skill/create-custom-demo-video`) the same
way as a built-in skill; `job.json`'s `style` is the user style's id.

### job.json

```jsonc
{
  "style": "walkthrough",                                     // walkthrough | polished | launch | spotlight | neon | airy | aurora | halo | kinetic | sky | s-<uuid> (a user style): the skill running
  "prompt": "Add a closing screen with the pricing page.",   // "" when only Length or Frame changed
  "history": ["Show how to build a resume…"],                 // earlier prompts of this demo, ≤ 5, oldest first
  "images": ["/…/demos/<d>/images/<uuid>.png"],               // reference images sent with this prompt; [] for none
  "previous": "/…/demos/<d>/v1/index.html",                  // the latest version; absent for v1
  "out": "/…/demos/<d>/v2/index.html",                       // already holds the starting point (Codex: …/v2/work/index.html)
  "reply": "/…/demos/<d>/v2/reply.txt",                      // the skill's answer when it leaves out unchanged (Codex: in work/)
  "length": 30,                                               // target seconds; null = Auto
  "options": { "voice": "ava", "music": "advertising-marketing", "format": "16:9", "fps": 30, "autoZoom": true, "frame": "browser", … },
                                                              // frame: the page's chrome (always set), drawn by the walkthrough
                                                              // and polished skills (assets/frames/); the rest info only
  "changed": ["length"],
  "repo": "/home/me/my-app",
  "progress": "/…/v2/progress.jsonl",                        // Codex: …/v2/work/progress.jsonl
  "tools": { "progress": "node …/progress.mjs …/progress.jsonl", "timeline": "<render cli> timeline …",
             "frames": "<render cli> frames … …/stills --options …/options.json",   // the agent appends the times
             "image": "node …/skill/image.mjs <repo> …/v2/assets" }   // + an image's path in repo: prints assets/<name>
  // Codex: "timeline" and "frames" are `node …/check.mjs …/work/checks …/checks timeline|frames` (Replix runs them;
  // see the security note above), with the same output; "image" writes into …/v2/work/assets.
}
```

### progress.jsonl

One line per step, appended by the skill (`node scripts/progress.mjs <file> "<label>"`) and then by the render
engine; the writer skill adds an optional detail (`"<label>" "<detail>"` → `"detail"`, e.g. `"5 of 10"`), and a line
with the last step's label replaces that step's detail instead of adding a step. Main tails the file; each line becomes the current step of the run card and the earlier ones are done. A
Codex job has two: the skill's is `work/progress.jsonl`, the render engine's `v<N>/progress.jsonl`; main tails both.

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
  pointer: [{ type: "move", time: 5.0, end: 5.9, box: { x, y, w, h } }, { type: "click", time: 5.98, box }],
  camera: true,                                   // optional: the page moves its own camera (launch, spotlight, neon, airy, aurora, halo, kinetic, sky), so no auto zoom
  sfx: [{ type: "swish", time: 1.2 }] }           // optional: sound cues (launch, spotlight, neon, airy, aurora, halo, sky): swish whoosh pop press chime sparkle ting
                                                  //   glint key count (key and count are half-second rolls, cued every 0.5 s)
                                                  //   impact riser (a hit a hard cut lands on; a 1.9 s build ending on its cue)
                                                  //   boom (a sub whoomp peaking on its cue: airy's change of shot) puff (a shape pops in) cheer (2.4 s of clapping)
                                                  //   snap (a page switches) typing (half a second of light typing, cued every 0.5 s) blip (a small glass
                                                  //   blip: a line or a chip appears) hiss (a 2.95 s noise build cut dead on its cue: aurora's iris)
                                                  //   tick (a crisp double tick as something pops in: sky's only designed sound)
```

The app reads it without the agent (`timeline` command, and pass 1 of every render) and uses it for the voice, the
caption overlay, the caption preview, auto zoom (skipped when `camera` is set) and the sound effects (`SFX` in
`render/audio.ts`: each synthesized once with ffmpeg into the cache, `sfx/<type>-v1.wav`, and mixed at its cue with
its own gain, its peak on the cue; an unknown type is a `timeline` warning).

## The render engine (`main/render`) and its CLI

The same Electron binary runs headless as a CLI when started with `--replix-render` (checked first thing in
`main/index.ts`; its own temp userData, no DB, no window, no single-instance lock):

```
<electron> <app> --no-sandbox --replix-render video <index.html> [--options options.json] [--out video.mp4] [--progress p.jsonl] [--scale 2]
                                                  [--music <file> --music-lufs <n>]
<electron> <app> --no-sandbox --replix-render frames <index.html> <outDir> <t1,t2,…> [--options options.json]
<electron> <app> --no-sandbox --replix-render timeline <index.html>
```

A packaged app has no `<app>`: `<binary> --no-sandbox --replix-render …`, and `resources/` is
`process.resourcesPath`. `video` writes `video.mp4`, `thumb.jpg`, `frame.jpg` and prints
`{"video","thumb","frame","duration","caption"}`; `--options` (an `Options` JSON) carries format, frame rate,
captions, voice, music and zoom (defaults: `DEFAULT_OPTIONS`; a `frame` passes and is ignored: the page draws it); `--scale 2` renders at twice the format's size
each way (4K: 3840×2160 for 16:9, the stage rasterized at that size, not upscaled; about 3× the time). A bundled
`music` id resolves through `TRACKS`; a user track's (`u-…`) needs `--music` (its file) and `--music-lufs` (its
loudness), which `renderInChild` adds from the track's row (this process has its own userData, no DB): without them
the render fails with `music file not given`. Its progress step is `Adding music`, with no name. The app runs `video` as a child process (the UI
stays responsive, TTS stays out of the app process). The voice model (Kokoro-82M q8, `resources/models`, pinned
and hash-checked by `scripts/fetch-model.mjs`) ships with the app and is never downloaded at runtime. TTS clips
(`kokoro-js` `generate` + `save`, one wav per caption) and the click sound are cached in `$XDG_CACHE_HOME/replix`
(default `~/.cache/replix`; macOS `~/Library/Caches/replix`). ffmpeg is `REPLIX_FFMPEG` or the bundled `ffmpeg-static`.

- **Compositor** (`resources/render/frame.html`): a W×H frame (16:9 1920×1080, 9:16 1080×1920, 1:1 1080×1080); the
  1280×800 stage scaled to fit and centred with black bars (or the colour of the page's
  `<meta name="replix-letterbox" content="<css colour>">`, which the launch, spotlight, neon, airy, aurora, halo, kinetic and sky skeletons set to their background; read on every frame, so a page that
  changes worlds changes its bars with it, as halo does between white and near-black and kinetic on each cut between its
  white and black scenes and with its end card), in a same-origin `srcdoc` iframe whose `<base>` is the
  page's folder (so `assets/…` loads); auto zoom inside
  the letterbox rect; captions on top in frame coordinates, in the user's style: main resolves it with
  `src/shared/captions.ts` (`k = min(W, H) / 540`, the render's bundled fonts) and passes it to `__frame.setup`.
- **Deterministic time** (`resources/render/clock.js`, inserted as the first script of `index.html`): a virtual
  clock replaces timers, `requestAnimationFrame`, `Date` and `performance.now`, drives every Web Animation's
  `currentTime` (CSS transitions and animations included) and tweens smooth scrolls.
- **Pipeline**: pass 1 plays the page on the virtual clock to the end → timeline; pass 2 steps it frame by frame
  at the options' frame rate (`fps`: 30 or 60, default 30), applies zoom and captions, captures each frame
  (marker row → `paint` bitmap) into ffmpeg (H.264, yuv420p, faststart); one extra clean capture at the first caption → `thumb.jpg` and `frame.jpg`. Audio: one
  Kokoro clip per caption at its start (sped up ≤ 1.35× or trimmed to fit before the next caption; its length is
  read from the wav header), the music bed with ducking under the voice, click sounds and the page's `sfx` cues; mixed and muxed. Voice is
  normalised to -16 LUFS (measured per render); music to -18 LUFS alone / -22 under the voice from the per-track
  loudness stored in `TRACKS` (`render/audio.ts`; measure again with ebur128 when a track changes, and set the same value in `TRACKS` in `src/shared/options.ts`, which sets the Audio tab's preview level), or a user track's,
  measured when it was added (`--music-lufs`).
- Render windows load only local files, data/blob URLs and Google Fonts; the network is otherwise blocked.

## The skills (`resources/skill/<name>`)

One per style: `create-product-demo-video` (walkthrough), `create-polished-demo-video` (polished) and
`create-launch-demo-video` (launch: a promo film of kinetic headlines and the real screens in 3D, its own engine:
`words`, `scene`, `isolate`, `tunnel`, `progress`, `success`, `cta`, `sparkle`, `tagline`, `logo`; it sets the
timeline's `camera` and `sfx` and the `replix-letterbox` meta; `assets/REFERENCE.md` names the video it was modelled
on) and `create-spotlight-demo-video` (spotlight: one task
told by the UI one piece at a time on an empty canvas, its own engine: `title`, `scene`, `look`, `isolate`, `focus`,
`show`, `status`, `hide`, `loader`, `press`, `count`, `wall`, `tagline`, `logo`; it sets `camera`, `sfx` and the
letterbox meta too) and `create-neon-demo-video` (neon: a dark promo reel, one huge word then the thought small, the
real screens as neon-rimmed windows in 3D swapped through an echo stack, white interludes, its own engine: `big`,
`line`, `prompt`, `brand`, `scene`, `look`, `swap`, `light`, `dark`, `count`, `orb`, `verbs`, `wheel`, `collage`,
`deck`, `logo`; it sets `camera`, `sfx` and the letterbox meta too) and `create-airy-demo-video` (airy: a SaaS explainer on
a brand-tinted haze, a flat illustrated persona from problem to outcome, the brand ring becoming the logo, a step strand and
converging lines, then the real screens on a floating app card cut on motion, its own engine: `persona`, `clutter`, `feel`,
`brand`, `steps`, `converge`, `node`, `scene`, `highlight`, `focus`, `show`, `confetti`, `windows`, `next`, `word`, `team`,
`logo`; it sets `camera`, `sfx` and the letterbox meta too; `assets/REFERENCE.md` names the video it was modelled on) and
`create-aurora-demo-video` (aurora: a 20–35 s dark SaaS teaser on a night sky in the brand's hue lit by one beam of light: the
logo over a rising planet, the first real screen rising out of the horizon as a glass window under a title pair with copies of
real UI floating beside it, a pull-back into a backlit depth shot where one real click changes the page, then hard cuts on
motion to an orbit of glass bubbles, a question and the product's answer, and feature cards bending into a turning ring, and a
star-shaped iris that becomes the logo; its own engine: `brand`, `scene`, `focus`, `swap`, `show`, `type`, `orbit`, `ask`,
`ring`, `logo`; it sets `camera`, `sfx` and the letterbox meta too; `assets/REFERENCE.md` names the video it was modelled on) and
`create-halo-demo-video` (halo: a launch film that cuts between a white world with soft brand rings and short
near-black interludes, a brand diamond as bullet, wipe, caret and full stop, the real screens in a glowing bezel reframed
again and again, its own engine: `open`, `lead`, `caret`, `punch`, `pain`, `screen`, `caption`, `lift`, `pull`, `show`,
`focus`, `pan`, `forget`, `list`, `icon`, `title`, `card`, `flip`, `side`, `contrast`, `orbit`, `turn`, `tagline`,
`logo`; it sets `camera`, `sfx` and the letterbox meta, which it switches with the world; `assets/REFERENCE.md` names
the video it was modelled on) and
`create-kinetic-demo-video` (kinetic: a feature tour in kinetic type on white with black interludes, headlines that build word
by word over the real screens in rimmed 3D windows, one move per feature, its own engine: `line`, `feature`, `scene`, `lift`,
`macro`, `orbit`, `draw`, `ring`, `pill`, `tiles`, `working`, `split`, `typed`, `letters`, `dark`, `light`, `logo`; it sets
`camera` and the letterbox meta (switched per scene) and cues no sound effects of its own; `assets/REFERENCE.md` names the
video it was modelled on) and
`create-sky-demo-video` (sky: a story told in words on an off-white canvas, the artefact writing itself and leaking into
other tools, a pile-up, a statement, a question over an orbit diagram, a giant "Meet" and the logo on a sky of clouds,
then the real screens rising out of the clouds in close-ups cut on motion, a second chapter on a warm wallpaper, a
closing thought and the logo on the clouds; its own engine: `doc`, `marks`, `pile`, `line`, `orbit`, `meet`, `scene`,
`focus`, `track`, `show`, `hide`, `type`, `end`; it sets `camera`, `sfx` and the letterbox meta too; its backdrop photo is
`assets/assets/sk-sky.jpg`, which every v1 starts with, and `assets/REFERENCE.md` names the video and the photo).
A user style's generated skill (`styles/<id>/pass<N>/skill/create-custom-demo-video`, frontmatter
`name: create-custom-demo-video`) has the same layout and contract; it names no other style or skill, and its
"another style" reply ends "…start a new demo and pick that style.". The writer that makes it,
`resources/skill/write-video-style/` (`SKILL.md`, `references/`, `scripts/progress.mjs`, `prep.mjs` (ffmpeg given as
its first argument: frames, contact sheets, scenes, energy and an audio onset list), `compose.mjs` (a test page from
the try-on version's screens, written only into its fixed output folder)), is product code too: Prep → Analyse (one
subagent per 5–6 s slice plus one global and one audio, in parallel) → Design → Build → Prove (the test film, stills
compared with the reference sheets, at most 3 rounds); a refine pass starts from `previous` and changes only what its
prompt asks; each phase skips work whose outputs exist (resume).
Each has the same layout and job contract:

```
SKILL.md                 what the agent does with a job.json: map the flow, read the source, write/edit index.html, verify stills
assets/skeleton.html     placeholder shell + token scale + the playback engine that records window.__timeline
assets/frames/*.html     walkthrough and polished only: none, browser, window and laptop.html, each a FRAME:CSS and a
                         FRAME:HTML block that replace the skeleton's marked regions; data-frame on #stage (walkthrough)
                         or #window (polished) names the page's frame
scripts/progress.mjs     node scripts/progress.mjs <progress.jsonl> "<label>"
```

All use `resources/skill/image.mjs` (`tools.image`): it copies an image (png, jpg, gif, webp, avif, svg, ≤ 10 MB)
from inside the repo (after links are followed) into the page's `assets/` as `<name>-<sha256 prefix>.<ext>` and
prints `assets/<that name>`, the URL the page uses. Codex's `tools.timeline` and `tools.frames` go through
`resources/skill/check.mjs` (see above).

Every screen is a transcription of the real UI, read from the source files the prompted flow needs. v2 and later
edit a copy of the latest `index.html`. Captions are `say(text)`; each stays on screen at least 1.2 s + 0.45 s per word, so the Kokoro voice fits at 1× even when Voice is Off.

## Updates

`main/updater.ts` runs electron-updater against the GitHub releases feed of the public
`VirtualPirate/replix-desktop-release` repo (this one is private; `build.publish` in `package.json`,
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
| `REPLIX_E2E=1` | Test mode: no single-instance lock, no session replay (`api.e2e`) |
| `REPLIX_USER_DATA=<dir>` | Use this userData dir (fresh profile per test run) |
| `REPLIX_PICK_FOLDER=<path>` | `files.pickFolder` returns this folder without a dialog |
| `REPLIX_PICK_VIDEO=<path>` | `styles.pickVideo` probes this file without a dialog (read on every call: e2e sets it in main with `app.evaluate`) |
| `REPLIX_SAVE_DIR=<dir>` | `files.save` and `files.pickSave` answer `<dir>/<defaultName>` without a dialog |
| `REPLIX_API_URL=<url>` | The email-verification backend (`verify.*`) instead of `https://api.replix.pro`; e2e points it at its `node:http` fake |
| `REPLIX_CLAUDE_BIN=<path>` | Use this executable instead of the detected `claude` (e.g. `e2e/fake-claude.mjs`); a missing path = not installed |
| `REPLIX_CODEX_BIN=<path>` | The same for `codex` (e.g. `e2e/fake-codex.mjs`, which is fake-claude speaking `codex exec --json` and `codex debug models`) |
| `REPLIX_MODEL=<id>` | Overrides the model of every Claude job |
| `REPLIX_FFMPEG=<path>` | Use this ffmpeg instead of the bundled `ffmpeg-static` |
| `REPLIX_UPDATE_URL=<url>` | Packaged app: check this generic feed (a folder served over HTTP with `latest-linux.yml` and the AppImage) instead of GitHub, also under `REPLIX_E2E` |
| `REPLIX_FAKE_LOG=<file>` | fake-claude/fake-codex: append one JSON line per run (agent, argv, model, effort, skill, skillPath, prompt, job, frame: `{from, to}`, the page's frame and the job's, which a walkthrough or polished run swaps in as its SKILL.md says, null for a style without frames); they take `/<any create-…-video skill> <job.json>` (a user style's `/create-custom-demo-video` too) / `[$<skill>](<SKILL.md>) <job.json>`. fake-claude also takes `/write-video-style <job.json>` as the fake writer: the four progress labels (`Reading the video` twice, `1 of 2`, `2 of 2`), the kinetic skill copied as `<out>/skill/create-custom-demo-video` (renamed in its SKILL.md), a `style.json` (Launch, 20–30 s, ownCamera) and `proof/index.html`, a copy of the try-on page with its `assets/` |
| `REPLIX_FAKE_FAIL_ONCE=<file>` | fake-claude: if the file exists, delete it and exit without writing `index.html` (one failed run; a style job: without its outputs) |
| `REPLIX_FAKE_HANG_ONCE=<file>` | fake-claude: if the file exists, delete it and, after the 2nd step, wait until killed (one run to stop) |
| `REPLIX_FAKE_REPLY_ONCE=<file>` | fake-claude: if the file exists, delete it, write `job.reply` and leave `job.out` unchanged (one answered run) |
