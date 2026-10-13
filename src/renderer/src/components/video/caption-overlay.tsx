import { useLayoutEffect, useRef } from "react";
import type { CaptionStyle } from "@shared/types";
import { captionStyles } from "@/lib/captions";
import { cn } from "@/components/ui/cn";

// Anchors inside the frame; X/Y offsets nudge from there.
const position = {
  top: "top-(--rx-caption-edge)",
  middle: "top-1/2 -translate-y-1/2",
  bottom: "bottom-(--rx-caption-edge)",
};

/** Caption line over the preview. `scale` keeps size proportional to the frame. */
export function CaptionOverlay({ text, settings: s, scale = 1 }: { text: string | null; settings: CaptionStyle; scale?: number }) {
  const layer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLParagraphElement>(null);
  // The X/Y offset moves the caption, but never past the frame's edge (as in the render, resources/render/frame.js).
  useLayoutEffect(() => {
    const l = layer.current;
    const frame = l?.parentElement?.getBoundingClientRect();
    if (!l || !frame || !box.current) return;
    l.style.translate = "0px 0px";
    const r = box.current.getBoundingClientRect();
    l.style.translate = `${Math.max(0, frame.left - r.left) - Math.max(0, r.right - frame.right)}px ${Math.max(0, frame.top - r.top) - Math.max(0, r.bottom - frame.bottom)}px`;
  });
  if (!s.captions || !text) return null;
  const st = captionStyles(s, scale);
  return (
    // The full-frame layer carries the X/Y nudge, so % offsets are % of the frame.
    <div ref={layer} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20" style={{ transform: `translate(${s.captionX ?? 0}%, ${s.captionY ?? 0}%)` }}>
      <div className={cn("absolute inset-x-0 flex justify-center px-[8%]", position[s.captionPosition])}>
        <p ref={box} className="max-w-full text-center leading-tight" style={st.box}>
          <span style={st.text}>{text}</span>
        </p>
      </div>
    </div>
  );
}
