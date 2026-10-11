// "Share a link" without a cloud: a small HTTP server on this computer that
// anyone on the same network can open. Started on the first link request.
import { createReadStream } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { findShare } from "../db";
import { allowed, fileResponse } from "../files";
import { sharePage, type SharePage } from "./page";

const PORT = 47321;
let server: Server | null = null;
let listening: Promise<number> | null = null;

/** Short share id for one version of one demo (same as the prototype's lib/exports.ts). */
export const shareId = (demoId: string, version: number) => `${demoId}${version.toString(36)}`;

/** This computer's LAN IPv4 (home/office ranges first, docker-style 172.16/12 last), else loopback. */
function lanAddress(): string {
  const all = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => a!.address);
  return [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./, /./].map((re) => all.find((a) => re.test(a))).find(Boolean) ?? "127.0.0.1";
}

function listen(s: Server, port: number): Promise<number> {
  return new Promise((ok, fail) => {
    s.once("error", fail);
    s.listen(port, "0.0.0.0", () => {
      s.off("error", fail);
      ok((s.address() as AddressInfo).port);
    });
  });
}

function start(): Promise<number> {
  server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, sharePage({ kind: "gone" }));
      else res.destroy();
    });
  });
  const s = server;
  return listen(s, PORT).catch(() => listen(s, 0));
}

export async function link(input: { demoId: string; version: number }): Promise<string> {
  listening ??= start().catch((e) => {
    listening = null;
    throw e;
  });
  const port = await listening;
  return `http://${lanAddress()}:${port}/s/${shareId(input.demoId, input.version)}`;
}

export function closeShare(): void {
  server?.close();
  server?.closeAllConnections();
  server = null;
  listening = null;
}

const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function send(res: ServerResponse, status: number, html: string) {
  res.writeHead(status, { ...SECURITY, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(html);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const m = new URL(req.url ?? "/", "http://x").pathname.match(/^\/s\/([A-Za-z0-9_-]{2,80})(\/video\.mp4)?\/?$/);
  if ((req.method !== "GET" && req.method !== "HEAD") || !m) return send(res, 404, sharePage({ kind: "gone" }));
  const found = findShare(m[1]);
  const video = found?.version.video;
  const shared = found?.version.access === "link" && !!video && (await allowed(video));

  if (m[2]) {
    if (!shared) return send(res, 404, sharePage({ kind: "gone" }));
    const { status, headers, range } = await fileResponse(video!, req.headers.range);
    res.writeHead(status, { ...headers, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" });
    if (!range || req.method === "HEAD") return res.end();
    createReadStream(video!, range).on("error", () => res.destroy()).pipe(res);
    return;
  }

  if (!found) return send(res, 404, sharePage({ kind: "gone" }));
  if (found.version.access !== "link") return send(res, 200, sharePage({ kind: "private" }));
  if (!shared) return send(res, 404, sharePage({ kind: "gone" }));
  const v = found.version;
  const page: SharePage = {
    kind: "video",
    name: found.demoName,
    label: v.name ?? `Version ${v.number}`,
    seconds: v.duration ?? v.scenes.reduce((t, s) => t + s.duration, 0),
    format: found.format,
    src: `/s/${m[1]}/video.mp4`,
  };
  send(res, 200, sharePage(page));
}
