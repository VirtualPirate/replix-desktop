#!/usr/bin/env node
// Puts the Kokoro voice model (Kokoro-82M, ONNX q8, ~90 MB) in resources/models/, which the installers bundle
// (package.json build.extraResources), so the app never downloads it. Runs on `npm install` (postinstall).
// Pinned to one Hugging Face revision; every file is checked against its sha256, and a file already in place
// with the right hash is kept.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "onnx-community/Kokoro-82M-v1.0-ONNX"; // MODEL in src/main/render/audio.ts
const REVISION = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";
const FILES = {
  "config.json": "df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f",
  "tokenizer.json": "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34",
  "tokenizer_config.json": "be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20",
  "onnx/model_quantized.onnx": "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478",
};

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "resources", "models", REPO);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

for (const [file, hash] of Object.entries(FILES)) {
  const dest = join(dir, file);
  if (existsSync(dest) && sha256(readFileSync(dest)) === hash) continue;
  const url = `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256(buf) !== hash) throw new Error(`${url}: sha256 mismatch`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(`${dest}.part`, buf);
  renameSync(`${dest}.part`, dest);
  console.log(`fetch-model: ${file}`);
}
