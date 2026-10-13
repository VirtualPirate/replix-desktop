import type { CSSProperties } from "react";
import { captionStyles as shared } from "@shared/captions";
import type { CaptionFill, CaptionFont, CaptionPreset, CaptionStyle } from "@shared/types";

// Caption look: presets, fonts, fills and colours, plus the preview's style
// resolver (@shared/captions with the app's font families). Colours here are user content (what ends up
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
  { value: "boxed", label: "Boxed", set: { captionFont: "sans", captionWeight: 500, captionFill: "solid", captionFillColor: "#000000", captionFillOpacity: 60, captionColor: "#ffffff", captionCase: "normal" } },
  { value: "glass", label: "Glass", set: { captionFont: "sans", captionWeight: 600, captionFill: "glass", captionFillOpacity: 40, captionColor: "#ffffff", captionCase: "normal" } },
  { value: "highlight", label: "Highlight", set: { captionFont: "sans", captionWeight: 700, captionFill: "highlight", captionFillColor: "#ffd84d", captionFillOpacity: 100, captionColor: "#111111", captionCase: "normal" } },
  { value: "outline", label: "Outline", set: { captionFont: "sans", captionWeight: 800, captionFill: "outline", captionFillColor: "#000000", captionColor: "#ffffff", captionCase: "normal" } },
  { value: "editorial", label: "Editorial", set: { captionFont: "serif", captionWeight: 400, captionFill: "none", captionColor: "#ffffff", captionCase: "normal" } },
  { value: "loud", label: "Loud", set: { captionFont: "condensed", captionWeight: 700, captionFill: "none", captionColor: "#ffffff", captionCase: "upper" } },
  { value: "soft", label: "Soft", set: { captionFont: "rounded", captionWeight: 800, captionFill: "solid", captionFillColor: "#7b6cf6", captionFillOpacity: 100, captionColor: "#ffffff", captionCase: "normal" } },
  { value: "terminal", label: "Terminal", set: { captionFont: "mono", captionWeight: 500, captionFill: "solid", captionFillColor: "#000000", captionFillOpacity: 80, captionColor: "#5eead4", captionCase: "normal" } },
];

const FONTS = Object.fromEntries(captionFonts.map((f) => [f.value, f.css])) as Record<CaptionFont, string>;

/** Styles for the caption box (outer) and text (inner). Every size is × `scale`, as in the render. */
export const captionStyles = (s: CaptionStyle, scale: number) => shared(s, scale, FONTS) as { box: CSSProperties; text: CSSProperties };
