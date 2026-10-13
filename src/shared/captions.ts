import type { CaptionFont, CaptionStyle } from "./types";

// The one caption style resolver: the app's preview (lib/captions.ts) and the render
// (render/index.ts → resources/render/frame.js) both use it, each with its own font families.

function rgba(hex: string, alpha: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha})`;
}

const isDark = (hex: string) => {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90;
};

/** Styles (camelCase CSS) for the caption box (outer) and text (inner). Every size is × `k`. */
export function captionStyles(s: CaptionStyle, k: number, fonts: Record<CaptionFont, string>): { box: Record<string, string>; text: Record<string, string> } {
  const size = s.captionSize * k;
  const a = s.captionFillOpacity / 100;
  const upper = s.captionCase === "upper";
  const text: Record<string, string> = {
    fontFamily: fonts[s.captionFont],
    fontWeight: String(s.captionWeight),
    fontSize: `${size}px`,
    color: s.captionColor,
    textTransform: upper ? "uppercase" : "none",
    letterSpacing: upper ? "0.04em" : "normal",
  };
  // The box gets the text's size too: its own line (the strut) is then no taller than the text's, at any scale.
  const box: Record<string, string> = { fontSize: `${size}px` };
  const pad = `${8 * k}px ${12 * k}px`;

  switch (s.captionFill) {
    case "none":
      // Light text on light product screens: a tight dark edge plus a soft halo keeps it readable.
      if (!isDark(s.captionColor)) text.textShadow = `0 0 ${k}px rgb(0 0 0), 0 0 ${2 * k}px rgb(0 0 0 / 0.85), 0 ${k}px ${3 * k}px rgb(0 0 0 / 0.7), 0 0 ${14 * k}px rgb(0 0 0 / 0.45)`;
      break;
    case "solid":
      Object.assign(box, { background: rgba(s.captionFillColor, a), padding: pad, borderRadius: `${6 * k}px` });
      break;
    case "glass":
      // Dark frosted glass: stays readable over light product UI.
      Object.assign(box, {
        background: rgba("#16161a", Math.max(0.12, a * 0.8)),
        backdropFilter: `blur(${14 * k}px) saturate(160%)`,
        border: `${k}px solid ${rgba("#ffffff", 0.22)}`,
        boxShadow: `inset 0 ${k}px 0 rgb(255 255 255 / 0.18), 0 ${8 * k}px ${24 * k}px rgb(0 0 0 / 0.3)`,
        padding: pad,
        borderRadius: `${12 * k}px`,
      });
      if (!isDark(s.captionColor)) text.textShadow = `0 ${k}px ${2 * k}px rgb(0 0 0 / 0.35)`;
      break;
    case "highlight":
      Object.assign(text, {
        background: rgba(s.captionFillColor, Math.max(a, 0.2)),
        padding: "0.08em 0.35em",
        borderRadius: `${6 * k}px`,
        boxDecorationBreak: "clone",
        lineHeight: "1.55",
      });
      break;
    case "outline":
      // Chromium still only has the prefixed text stroke.
      Object.assign(text, { WebkitTextStroke: `${Math.max(1.5 * k, size / 12)}px ${s.captionFillColor}`, paintOrder: "stroke fill" });
      break;
  }
  return { box, text };
}
