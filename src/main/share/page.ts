// The public share page, transcribed from the prototype's src/app/s/[shortId]/share-view.tsx
// with its design tokens (src/styles/tokens.css) inlined.
import type { VideoFormat } from "@shared/types";

export type SharePage =
  | { kind: "gone" }
  | { kind: "private" }
  | { kind: "video"; name: string; label: string; seconds: number; format: VideoFormat; src: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** m:ss (prototype formatTime). */
const formatTime = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const RATIO: Record<VideoFormat, [number, number]> = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1] };

const LOGO = `<svg width="14" height="14" viewBox="0 0 48 48" fill="none" aria-hidden="true"><mask id="rx-mark"><rect width="48" height="48" fill="white"/><polygon points="27,24 27,34 35,29" fill="black"/></mask><rect x="4" y="4" width="28" height="22" rx="5" fill="currentColor" opacity="0.28"/><rect x="10" y="11" width="28" height="22" rx="5" fill="currentColor" opacity="0.58"/><rect x="16" y="18" width="28" height="22" rx="5" fill="currentColor" mask="url(#rx-mark)"/></svg>`;

const CSS = `
:root{--bg:#0f0f10;--text:#f2f2f2;--muted:rgb(242 242 242/.6);--track:rgb(255 255 255/.12);
--sans:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display",system-ui,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
--mono:ui-monospace,"SF Mono","JetBrains Mono","Cascadia Mono",Menlo,monospace;color-scheme:dark}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font-family:var(--sans);-webkit-font-smoothing:antialiased}
main{display:flex;min-height:100dvh;align-items:center;justify-content:center;padding:64px 16px}
.wrap{width:100%;max-width:960px}
h1{font-size:22px;line-height:28px;font-weight:600}
.meta{margin-top:4px;font-family:var(--mono);font-size:13px;line-height:18px;color:var(--muted);font-variant-numeric:tabular-nums}
video{display:block;margin:20px auto 0;max-width:100%;border-radius:10px;background:#000}
.private{text-align:center;font-size:15px;line-height:22px;font-weight:400;color:var(--muted)}
.gone{text-align:center;font-size:28px;line-height:34px;font-weight:600;letter-spacing:-0.01em;padding-bottom:80px}
.made{position:fixed;right:16px;bottom:16px;display:flex;align-items:center;gap:6px;font-size:12px;line-height:16px;color:var(--muted)}
`;

export function sharePage(p: SharePage): string {
  let title = "Replix";
  let body: string;
  if (p.kind === "video") {
    const [w, h] = RATIO[p.format] ?? RATIO["16:9"];
    title = `${p.name} · Replix`;
    body = `<div class="wrap">
<h1>${esc(p.name)}</h1>
<p class="meta">${esc(p.label)} · ${formatTime(p.seconds)}</p>
<video controls playsinline preload="metadata" src="${esc(p.src)}" style="aspect-ratio:${w}/${h};width:min(100%,calc((100dvh - 220px) * ${w} / ${h}))"></video>
</div>`;
  } else if (p.kind === "private") body = `<h1 class="private">This demo is private.</h1>`;
  else body = `<h1 class="gone">This demo doesn't exist anymore</h1>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><main>${body}</main><span class="made">${LOGO}Made with Replix</span></body></html>`;
}
