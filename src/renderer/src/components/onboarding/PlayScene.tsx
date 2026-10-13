import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/components/ui/cn";

// The onboarding scene, a video playing: the cursor clicks a card, the view
// zooms in, captions come and go, with voice and music cards floating around
// it. Static markup on a stage with the dot grid and a soft light behind it;
// globals.css (.onb-*) scales it to fit and plays it on a 6 s loop. Positions
// are scene pixels from the world origin (the stage centre).

const white = (a: number) => `rgb(255 255 255 / ${a})`;

type Box = { x: number; y: number; w: number; h: number };
const box = ({ x, y, w, h }: Box): CSSProperties => ({ left: x, top: y, width: w, height: h });

/** Frosted glass panel. */
function Glass({ className, style, children, ...b }: Box & { className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div className={cn("onb-glass", className)} style={{ ...box(b), ...style }}>
      {children}
    </div>
  );
}

/** Skeleton text bar. */
const Bar = ({ x, y, w, className }: { x: number; y: number; w: number; className?: string }) => <div className={cn("onb-bar", className)} style={{ left: x, top: y, width: w }} />;

const SIDEBAR_BARS = [
  [12, 16, 30],
  [12, 34, 44],
  [12, 48, 36],
  [12, 62, 40],
  [86, 14, 150],
];

/** The music card's bars: their heights in the still frame (reduced motion); they bounce otherwise. */
const WAVE = Array.from({ length: 12 }, (_, i) => 6 + Math.abs(Math.sin(15.6 + i * 0.7)) * 30);

export function PlayScene({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("onb-stage relative h-(--rx-onb-stage-h) w-full", className)}>
      <div className="onb-grid" />
      <div className="onb-light" />
      <div className="onb-world">
        <Glass x={-200} y={-128} w={400} h={225} style={{ borderRadius: 14, overflow: "hidden" }}>
          <div className="onb-zoom absolute inset-0">
            <div className="absolute inset-y-0 left-0" style={{ width: 70, background: white(0.05), borderRight: `1px solid ${white(0.08)}` }} />
            {SIDEBAR_BARS.map(([x, y, w]) => (
              <Bar key={`${x}-${y}`} x={x} y={y} w={w} />
            ))}
            {[86, 190, 294].map((x) => (
              <div key={x} className={cn("onb-card", x === 190 && "onb-hot")} style={{ left: x }}>
                <Bar x={10} y={12} w={40} />
                <Bar x={10} y={50} w={60} />
              </div>
            ))}
            <div className="absolute" style={{ ...box({ x: 86, y: 122, w: 302, h: 60 }), borderRadius: 8, background: white(0.05) }} />
            <svg width="16" height="16" viewBox="0 0 24 24" className="onb-cursor absolute">
              <path d="M4 2l16 9-7 2-3 7z" fill="#fff" stroke="#0F0F10" />
            </svg>
            <div className="onb-ripple absolute" />
          </div>
          <Glass className="onb-caption" x={110} y={192} w={180} h={20} style={{ borderRadius: 999, background: "rgb(15 15 16 / 0.45)" }}>
            <Bar className="onb-cap-a" x={14} y={7} w={90} />
            <Bar className="onb-cap-b" x={110} y={7} w={50} />
          </Glass>
        </Glass>

        <Glass x={-150} y={110} w={300} h={34} style={{ borderRadius: 999, transform: "translateZ(40px)" }}>
          <div className="onb-controls">
            <span className="onb-pause" />
            <span className="onb-track">
              <span className="onb-fill" />
            </span>
            <span className="onb-time" />
          </div>
        </Glass>

        <Glass x={-300} y={-60} w={110} h={60} style={{ transform: "translateZ(-70px)" }}>
          {WAVE.map((h, i) => (
            <div key={i} className="onb-wave" style={{ left: 12 + i * 7.5, height: h, "--i": i } as CSSProperties} />
          ))}
        </Glass>

        <Glass x={180} y={30} w={120} h={50} style={{ transform: "translateZ(80px)" }}>
          <div className="absolute" style={{ left: 10, top: 13, width: 24, height: 24, borderRadius: "50%", background: white(0.22) }} />
          <Bar x={42} y={16} w={60} />
          <Bar x={42} y={28} w={40} />
        </Glass>
      </div>
    </div>
  );
}
