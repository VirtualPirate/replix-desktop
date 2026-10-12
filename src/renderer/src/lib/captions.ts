import type { CSSProperties } from "react";
import type { CaptionFill, CaptionFont, CaptionPreset, CaptionStyle } from "@shared/types";

// Caption look: presets, fonts, fills and colours, plus the style resolver
// used by the preview overlay. Colours here are user content (what ends up
// burned into the video), so they live as data rather than theme tokens.

export const captionFonts: { value: CaptionFont; label: string; css: string }[] = [
  // The render's fonts (resources/render/fonts), so the preview matches the video.
  { value: "sans", label: "Sans", css: '"Inter Variable", sans-serif' },
  { value: "serif", label: "Serif", css: "var(--rx-font-serif)" },
  { value: "mono", label: "Mono", css: '"JetBrains Mono Variable", monospace' },
  { value: "rounded", label: "Rounded", css: "var(--rx-font-rounded)" },
  { value: "condensed", label: "Condensed", css: "var(--rx-font-condensed)" },
];

export const captionWeights: { value: CaptionStyle["captionWeight"]; label: string }[] = [
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Heavy" },
];

export const captionFills: { value: CaptionFill; label: string }[] = [
  { value: "none", label: "None" },
  { value: "solid", label: "Solid" },
  { value: "glass", label: "Glass" },
  { value: "highlight", label: "Highlight" },
  { value: "outline", label: "Outline" },
];

export const captionColours = [
  { value: "#ffffff", label: "White" },
  { value: "#111111", label: "Black" },
  { value: "#ffd84d", label: "Yellow" },
  { value: "#7b6cf6", label: "Violet" },
  { value: "#5eead4", label: "Mint" },
  { value: "#ff7a6b", label: "Coral" },
  { value: "#60a5fa", label: "Sky" },
];

export const fillColours = [
  { value: "#000000", label: "Black" },
  { value: "#ffffff", label: "White" },
  { value: "#7b6cf6", label: "Violet" },
  { value: "#ffd84d", label: "Yellow" },
  { value: "#ff7a6b", label: "Coral" },
];

export const captionPresets: { value: Exclude<CaptionPreset, "custom">; label: string; set: Partial<CaptionStyle> }[] = [
  { value: "minimal", label: "Minimal", set: { captionFont: "sans", captionWeight: 500, captionFill: "none", captionColor: "#ffffff", captionCase: "normal" } },
  { value: "bold", label: "Bold", set: { captionFont: "sans", captionWeight: 700, captionFill: "none", captionColor: "#ffffff", captionCase: "normal" } },
  { value: "boxed", label: "Boxed", set: { captionFont: "sans", captionWeight: 500, captionFill: "solid", captionFillColor: "#000000", captionFillOpacity: 60, captionColor: "#ffffff" } },
  { value: "glass", label: "Glass", set: { captionFont: "sans", captionWeight: 600, captionFill: "glass", captionFillOpacity: 40, captionColor: "#ffffff" } },
  { value: "highlight", label: "Highlight", set: { captionFont: "sans", captionWeight: 700, captionFill: "highlight", captionFillColor: "#ffd84d", captionFillOpacity: 100, captionColor: "#111111", captionCase: "normal" } },
  { value: "outline", label: "Outline", set: { captionFont: "sans", captionWeight: 800, captionFill: "outline", captionFillColor: "#000000", captionColor: "#ffffff", captionCase: "normal" } },
  { value: "editorial", label: "Editorial", set: { captionFont: "serif", captionWeight: 400, captionFill: "none", captionColor: "#ffffff", captionCase: "normal" } },
  { value: "loud", label: "Loud", set: { captionFont: "condensed", captionWeight: 700, captionFill: "none", captionColor: "#ffffff", captionCase: "upper" } },
  { value: "soft", label: "Soft", set: { captionFont: "rounded", captionWeight: 800, captionFill: "solid", captionFillColor: "#7b6cf6", captionFillOpacity: 100, captionColor: "#ffffff", captionCase: "normal" } },
  { value: "terminal", label: "Terminal", set: { captionFont: "mono", captionWeight: 500, captionFill: "solid", captionFillColor: "#000000", captionFillOpacity: 80, captionColor: "#5eead4", captionCase: "normal" } },
];

function rgba(hex: string, alpha: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha})`;
}

const isDark = (hex: string) => {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90;
};

/** Styles for the caption box (outer) and text (inner). Every size is × `scale`, as in the render (resources/render/frame.js). */
export function captionStyles(s: CaptionStyle, scale: number): { box: CSSProperties; text: CSSProperties } {
  const k = scale;
  const size = s.captionSize * k;
  const font = captionFonts.find((f) => f.value === s.captionFont)?.css ?? captionFonts[0].css;
  const a = s.captionFillOpacity / 100;
  const text: CSSProperties = {
    fontFamily: font,
    fontWeight: s.captionWeight,
    fontSize: `${size}px`,
    color: s.captionColor,
    textTransform: s.captionCase === "upper" ? "uppercase" : "none",
    letterSpacing: s.captionCase === "upper" ? "0.04em" : undefined,
  };
  const box: CSSProperties = {};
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
      Object.assign(box, {
        // Dark frosted glass: stays readable over light product UI.
        background: rgba("#16161a", Math.max(0.12, a * 0.8)),
        backdropFilter: `blur(${14 * k}px) saturate(160%)`,
        WebkitBackdropFilter: `blur(${14 * k}px) saturate(160%)`,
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
        WebkitBoxDecorationBreak: "clone",
        lineHeight: 1.55,
      });
      break;
    case "outline":
      Object.assign(text, {
        WebkitTextStroke: `${Math.max(1.5 * k, size / 12)}px ${s.captionFillColor}`,
        paintOrder: "stroke fill",
      });
      break;
  }
  return { box, text };
}
