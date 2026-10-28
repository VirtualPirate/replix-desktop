---
name: video-style-skill-writer
description: Use when the user wants Replix videos to look like a reference video (a YouTube link, an mp4, a competitor's launch film), asks to "copy this style", "make a style like this", or wants a new demo style next to Walkthrough, Polished and Launch.
---

# Video style skill writer

## Overview

A Replix demo style is product code: one skill folder under `resources/skill/` (SKILL.md, a skeleton with a playback
engine, a progress script) plus a few lines of app wiring. Copying a video's style means measuring its motion
language precisely, turning it into engine calls an agent composes, and proving it on real screens. The agent that
later runs the style never sees the reference: everything it needs must be in the engine and the SKILL.md.

**Core principle: measure, don't guess.** Every duration, easing, size and colour in the engine comes from frames of
the reference, not from taste. Analysts work from extracted frames and pixel measurements; you verify the result by
rendering it and comparing frames side by side.

Read `CLAUDE.md` and `ARCHITECTURE.md` first. The existing styles are the templates:
`resources/skill/create-polished-demo-video/` (motion on a browser window) and
`resources/skill/create-launch-demo-video/` (a promo film whose page owns its camera). Start from whichever is closer.

## Before you start

Confirm with the user, in one message: the reference (one link or file; 2–3 for a pattern), the style's name (card
label, short tag, one-line description, id), and the cost. Analysts are one subagent per 5–6 s of reference plus two
(8 for a 33 s video), ~300k tokens each, and the final real-agent check costs real money (a launch v1 took ~20 min and
~$8): ask before running it. Settle with the user anything the style needs that the app doesn't do per style today
(default voice, music or caption options; a new music track): see `references/integration.md` › Wiring a style.

## The process

| Phase | Do | Gate before moving on |
|---|---|---|
| 1 Prep | `bash .claude/skills/video-style-skill-writer/scripts/prep-reference.sh <url-or-file> <scratch>/ref`. Read every contact sheet yourself and write a beat outline: time ranges and what each beat is | You can name every beat and its time range |
| 2 Analyse | Spawn the analysts in parallel (one message, many Agent calls; they run in the background): one per 5–6 s slice (overlap 0.2 s, cut at beat boundaries), one **global** (look, type, palette, beat sheet, motion grammar, format), one **audio** (voice, tempo, SFX with ffmpeg recipes). Prompts: `references/analyst-prompts.md`. While they run, read the closest existing style's SKILL.md and skeleton in full | Every report is in. Subagents may be refused writing `.md` files: then the report arrives in their message; work from that |
| 3 Design | Turn the reports into an engine plan: the beats the style is made of → one engine call per beat, each with fixed timings from the reports; the colour and type tokens (derive them from `--brand` so any product fits); what the agent writes (screens, copy, the order of calls) vs what the engine owns (all motion). Decide which render-contract features it needs (`references/integration.md` › The render contract) | Every beat in the reference maps to a call or is deliberately dropped |
| 4 Build | Create `resources/skill/create-<id>-demo-video/`: `scripts/progress.mjs` (copy), `assets/skeleton.html` (engine + UI token scale + app-shell CSS + one example scene + a `play()` that uses every call), `SKILL.md` (modelled on the closest style's: job table, tools, reply text that names no other style, progress labels, v1/v2 steps, the film or flow template, API table **with the time each call takes**, length, captions, verify by looking, conventions, pitfalls). Engine rules: `references/integration.md` › Engine rules | After `npx electron-vite build` (the render CLI runs from `out/`), the bare skeleton plays clean: `npx electron . --no-sandbox --replix-render timeline <copy of skeleton>` prints an empty `warnings` array (the engine's own `warn()` lands there as `page error: motion: …`) |
| 5 Wire | Every touchpoint in `references/integration.md` › Wiring a style | `npm run typecheck` passes |
| 6 Prove | Build a test film from an existing version's real screens: `python3 .claude/skills/video-style-skill-writer/scripts/compose-test-page.py --help`. Render it (`--replix-render video … --options <opts.json>` with `fps: 30`), make contact sheets the same shape as the reference's (`ffmpeg -i v.mp4 -vf "fps=2,scale=480:-2,tile=6x3" sheet_%02d.jpg`) and full-res stills at key beats, and read them next to the reference's sheets. Fix, re-render, repeat | Every beat reads like the reference; no clipped text, hard edges, off-stage clicks, collisions with app CSS |
| 7 Verify | `npx electron-vite build`; `npm run check:db`; `node --experimental-strip-types src/renderer/src/lib/db-sync.check.mjs`; `node src/main/render/zoom.check.mjs`; `node e2e/full-flow.mjs --user-data <new dir> --fake --phases setup,project,rules,v1,style` (a fresh profile needs `setup,project,rules,v1` first: v1 checks the music `rules` changed, and the Style menu checks expect a walkthrough v1), then the full `--fake` run | All PASS |
| 8 Docs | `ARCHITECTURE.md` (styles, skill map, `job.json` style values, timeline fields, skills list) and `CLAUDE.md` (the skills paragraph) | Docs match the code |
| 9 Real run | Ask first. `node .claude/skills/video-style-skill-writer/scripts/real-run.mjs --help` (it drives Claude Code with the app's default model; a Codex run means picking a GPT model in the app by hand). Watch its step lines; read the agent's `play()` while it works; read the finished video's sheets | The agent used the calls as intended and the video holds up |

Report to the user with: what the style is, the files, the test results, a video path to watch, and what is left out.

## Common mistakes

| Mistake | Fix |
|---|---|
| Writing motion from memory of the video | Every number comes from an analyst's measurement or from your own frame comparison |
| Analysts given the whole video each | One slice each, plus one global and one audio: depth per beat is the point |
| A beautiful engine the agent can't drive | One call per beat, documented with its cost in ms; `play()` reads as a list of beats |
| Checking only typecheck and e2e | The style is visual: render it and look at frames until it matches |
| Testing on placeholder screens | Real transcribed screens expose framing, contrast and CSS collisions placeholders hide |
| Running the real agent without asking | It costs money and ~20 min: ask, then run once |

Engine and wiring lessons that each cost a render cycle are in `references/integration.md` › Lessons.
