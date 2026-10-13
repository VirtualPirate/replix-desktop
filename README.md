# Replix Desktop

Electron app that turns a local project folder into a product demo video with the Claude Code CLI installed on
your computer: pick a folder, type a prompt, get a video, refine it with more prompts.

- How it fits together (IPC, DB, files on disk, jobs, render engine, test hooks): [ARCHITECTURE.md](ARCHITECTURE.md)
- Commands, checks and how to verify a change: [CLAUDE.md](CLAUDE.md)

Requires Node 22+ to build and [Claude Code](https://docs.claude.com/en/docs/claude-code) signed in to run. The
first voice-over downloads the Kokoro voice model (~90 MB) into `~/.cache/replix`.

## Package

`npm run dist:linux` → `dist/` (AppImage 184 MB, deb 148 MB / 426 MB installed, `linux-unpacked/` 427 MB).
Electron is 283 MB of that; the rest is mostly the bundled ffmpeg (77 MB), onnxruntime (21 MB) and libvips
(16 MB, for transformers.js). macOS (dmg) is configured but untested; nothing is signed and there is no
auto-update.

Linux sandbox: Chromium's sandbox needs unprivileged user namespaces or a setuid `chrome-sandbox`. The AppImage
adds `--no-sandbox` by itself when user namespaces aren't usable (e.g. Ubuntu 24.04's AppArmor restriction), and
the deb's install script sets up `chrome-sandbox` or an AppArmor profile. Running `dist/linux-unpacked/replix`
directly on such a machine needs `--no-sandbox`. The render CLI child always gets `--no-sandbox` on Linux.
