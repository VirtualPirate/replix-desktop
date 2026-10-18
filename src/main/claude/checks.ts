// The render checks (`tools.timeline`, `tools.frames`) of an agent whose sandbox can't start the render engine
// (Codex: on macOS, Electron aborts under its Seatbelt profile). resources/skill/check.mjs, run in the sandbox, drops a
// request in `requests` (in the agent's work/ folder) and waits for its answer in `answers` (Replix's, read-only to the
// agent). Replix copies the page (and its assets/) to `html` and answers with what the render CLI printed for it, the
// same output the command gives Claude Code.
import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, mkdirSync, openSync, readdirSync, readSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runRenderCli } from "../render";

/** A file a sandboxed agent wrote, read without following a link it planted or blocking on a FIFO (main would hang). */
export function readRegular(file: string, limit: number): Buffer {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > limit) throw new Error(`${file} isn't a plain file of at most ${limit} bytes`);
    const buf = Buffer.alloc(st.size);
    return buf.subarray(0, readSync(fd, buf, 0, st.size, 0));
  } finally {
    closeSync(fd);
  }
}

// The images `tools.image` (resources/skill/image.mjs) copies into assets/ next to a page: same types and size.
const ASSET = /^[\w.-]+\.(png|jpe?g|gif|webp|avif|svg)$/i;

/** The images in a page's `assets/` folder: plain files only (a sandboxed agent's may hold links or FIFOs), none
 *  when it has no such folder. */
// ponytail: read whole into memory; at most 100 × 10 MB, stream the copy if pages ever carry that much.
export function readAssets(page: string): [string, Buffer][] {
  const dir = join(dirname(page), "assets");
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => ASSET.test(n)).slice(0, 100);
  } catch {
    return [];
  }
  return names.flatMap((n): [string, Buffer][] => {
    try {
      return [[n, readRegular(join(dir, n), 10 << 20)]];
    } catch {
      return [];
    }
  });
}

/** Writes them into the `assets/` folder next to `page`. */
export function writeAssets(page: string, files: [string, Buffer][]) {
  const dir = join(dirname(page), "assets");
  if (files.length) mkdirSync(dir, { recursive: true });
  for (const [n, b] of files) writeFileSync(join(dir, n), b);
}

type Paths = { requests: string; answers: string; page: string; html: string; stills: string; options: string };

/** The render CLI's argv for a request, from known fields only: the agent picks the tool and the frames' times. */
function argv(request: unknown, p: Paths): string[] {
  const { tool, args } = (request ?? {}) as { tool?: unknown; args?: unknown };
  const a = Array.isArray(args) ? args : [];
  if (tool === "timeline" && !a.length) return ["timeline", p.html];
  if (tool === "frames" && a.length === 1 && /^\d+(\.\d+)?(,\d+(\.\d+)?){0,29}$/.test(String(a[0]))) return ["frames", p.html, p.stills, String(a[0]), "--options", p.options];
  throw new Error("usage: <tools.timeline>, or <tools.frames> <t1,t2,…> (up to 30 times in seconds, comma-separated, no spaces)");
}

/** Answers requests one at a time (polled every 200 ms) until stop(), which also ends a check still running. */
export function serveChecks(p: Paths, signal: AbortSignal) {
  mkdirSync(p.requests, { recursive: true });
  mkdirSync(p.answers, { recursive: true });
  const stopped = new AbortController();
  const done = AbortSignal.any([signal, stopped.signal]);
  const next = async () => {
    const name = readdirSync(p.requests).find((n) => /^[0-9a-f-]{36}\.json$/.test(n));
    if (!name) return;
    const file = join(p.requests, name);
    let answer: { code: number | null; stdout: string; stderr: string };
    try {
      const args = argv(JSON.parse(readRegular(file, 4096).toString("utf8")), p);
      writeFileSync(p.html, readRegular(p.page, 64 << 20));
      writeAssets(p.html, readAssets(p.page));
      answer = await runRenderCli(args, AbortSignal.any([done, AbortSignal.timeout(10 * 60_000)]));
    } catch (e) {
      if (done.aborted) return; // the run is over: nobody waits for the answer
      answer = { code: 2, stdout: "", stderr: `replix-check: ${(e as Error).message}\n` };
    } finally {
      rmSync(file, { recursive: true, force: true });
    }
    // Whole, or not there: check.mjs reads it as soon as the name shows.
    const tmp = join(p.answers, `.${randomUUID()}`);
    writeFileSync(tmp, JSON.stringify(answer));
    renameSync(tmp, join(p.answers, name));
  };
  let busy: Promise<void> | null = null;
  const timer = setInterval(() => {
    busy ??= next()
      .catch(() => { /* its folder is gone: the agent's to break */ })
      .finally(() => (busy = null));
  }, 200);
  return {
    async stop() {
      clearInterval(timer);
      stopped.abort();
      await busy;
    },
  };
}
