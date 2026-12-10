# Replix Desktop

Electron app that turns a local project folder into a product demo video with Claude Code or Codex (OpenAI's CLI)
installed on your computer: pick a folder, type a prompt, get a video, refine it with more prompts.

![Replix: product demos, without recording a thing](docs/replix.png)

## What it does

You never record your screen. Pick the folder of your app's code and describe the video, for example "Show how
to add a task: click New task, type a title, then save it." Replix runs your own signed-in Claude Code or
Codex on it (the model you pick decides which): the agent reads the repo (read-only), finds the screens for that
flow, rebuilds them as a web page and scripts the steps, the pointer and the captions. Replix then renders that
page frame by frame into an mp4, zooms in on every click, and mixes in a voice-over that reads the captions,
background music and click sounds.

Every run makes a new version. Ask for a change in the chat and the agent makes the next version; change a
setting (voice, music, caption style, format, frame rate, auto zoom) and Replix re-renders without calling the
agent. When a version is right, download it.

- Captions in 10 styles, or your own font, weight, fill, color, size and position
- 4 voices (Kokoro TTS, runs on your computer) and 15 music tracks
- 16:9, 9:16 or 1:1, at 30 or 60 fps
- Runs on your own Claude Code or Codex, with your choice of model and effort; no Replix account

## Docs

- How it fits together (IPC, DB, files on disk, jobs, render engine, test hooks): [ARCHITECTURE.md](ARCHITECTURE.md)
- Commands, checks and how to verify a change: [CLAUDE.md](CLAUDE.md)
- How to contribute: [CONTRIBUTING.md](CONTRIBUTING.md)

Requires Node 22+ to build and [Claude Code](https://docs.claude.com/en/docs/claude-code) or
[Codex](https://github.com/openai/codex) signed in to run (either one, or both). The
Kokoro voice model (~90 MB) ships with the app; `npm install` fetches it into `resources/models/`
(`scripts/fetch-model.mjs`, pinned and hash-checked).

## Install

Debian and Ubuntu, from the apt repository (upgrades come from `apt upgrade`; key and removal in
[docs/install-apt.md](docs/install-apt.md)):

```bash
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://virtualpirate.github.io/replix-desktop-release/replix.asc \
  | sudo tee /etc/apt/keyrings/replix.asc >/dev/null
echo "deb [signed-by=/etc/apt/keyrings/replix.asc] https://virtualpirate.github.io/replix-desktop-release ./" \
  | sudo tee /etc/apt/sources.list.d/replix.list
sudo apt update && sudo apt install replix
```

The AppImage, macOS (dmg) and Windows builds are on the
[releases page](https://github.com/VirtualPirate/replix-desktop-release/releases). Nothing is signed: macOS refuses
the ad-hoc signed app on a download until `xattr -dr com.apple.quarantine /Applications/Replix.app`, Windows
shows SmartScreen. Only Linux has been run end to end.

## Package

`npm run dist:linux` → `dist/` (AppImage 245 MB, deb 210 MB / 515 MB installed, `linux-unpacked/` 516 MB).
Electron is 283 MB of that; the rest is mostly the Kokoro voice model (88 MB), the bundled ffmpeg (77 MB),
onnxruntime (21 MB) and libvips (16 MB, for transformers.js).

## Release

CI (`.github/workflows/ci.yml`) builds every installer on its own native runner (Linux, mac arm64, mac x64,
Windows), runs the checks and the fake e2e against the packaged Linux app, on every push and pull request.
To release:

1. Bump `version` in `package.json`, commit, then `git tag v<version> && git push origin main v<version>`.
2. CI uploads every installer and the `latest*.yml` update feeds to a **draft** release in the public
   [replix-desktop-release](https://github.com/VirtualPirate/replix-desktop-release) repo. Installed
   apps' updater and the apt repository read from there, not from this repo's releases.
3. Once CI's "finish the draft" job has passed (it writes the one `latest-mac.yml`), write the notes and
   publish the draft there (not as a prerelease). Installed apps see it within 6 hours
   (Replix › Check for Updates… at once): Windows and the AppImage download it and offer Restart; macOS and
   the deb link to the release. Publishing also runs that repo's `.github/workflows/apt.yml`, which rebuilds
   the apt repository on its GitHub Pages.

One-time setup: the `RELEASES_TOKEN` secret here (a fine-grained PAT, repository access
`replix-desktop-release` only, Contents: read and write), and the `APT_GPG_PRIVATE_KEY` secret on
`replix-desktop-release` ([docs/install-apt.md](docs/install-apt.md#the-signing-key)). Its Pages source
(GitHub Actions) and the `v*` tag rule on its `github-pages` environment are already set.

Linux sandbox: Chromium's sandbox needs unprivileged user namespaces or a setuid `chrome-sandbox`. The AppImage
adds `--no-sandbox` by itself when user namespaces aren't usable (e.g. Ubuntu 24.04's AppArmor restriction), and
the deb's install script sets up `chrome-sandbox` or an AppArmor profile. Running `dist/linux-unpacked/replix`
directly on such a machine needs `--no-sandbox`. The render CLI child always gets `--no-sandbox` on Linux.

## License

[MIT](LICENSE), except the bundled media: `resources/music/` (Pixabay Content License) and
`resources/voice-samples/` (Apache-2.0, Kokoro-82M), each listed in its folder's `LICENSES.md`, and the voice
model in `resources/models/` ([Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX), Apache-2.0).
