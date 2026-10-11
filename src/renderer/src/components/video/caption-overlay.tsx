import type { VideoSettings } from "@shared/types";
import { captionStyles } from "@/lib/captions";
import { cn } from "@/components/ui/cn";

// Anchors inside the frame; X/Y offsets nudge from there.
const position = {
  top: "top-(--rx-caption-edge)",
  middle: "top-1/2 -translate-y-1/2",
  bottom: "bottom-(--rx-caption-edge)",
};

/** Caption line over the preview. `scale` keeps size proportional to the frame. */
export function CaptionOverlay({ text, settings: s, scale = 1 }: { text: string | null; settings: VideoSettings; scale?: number }) {
  if (!s.captions || !text) return null;
  const st = captionStyles(s, scale);
  return (
    // The full-frame layer carries the X/Y nudge, so % offsets are % of the frame.
    <div aria-hidden="true" data-video-layer="" className="pointer-events-none absolute inset-0 z-20" style={{ transform: `translate(${s.captionX ?? 0}%, ${s.captionY ?? 0}%)` }}>
      <div className={cn("absolute inset-x-0 flex justify-center px-[8%]", position[s.captionPosition])}>
        <p className="max-w-full text-center leading-tight" style={st.box}>
          <span style={st.text}>{text}</span>
        </p>
      </div>
    </div>
  );
}
