#!/usr/bin/env node
process.env.REPLIX_FAKE_AGENT = "codex";
await import("./fake-claude.mjs");
