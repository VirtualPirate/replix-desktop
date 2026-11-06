import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Frame, Style } from "@shared/types";
import { cn } from "@/components/ui/cn";

// A video still of a made-up app inside a frame, in a demo's style: the Frame cards in Tools and the sample in the
// preview pane before v1. Drawn at 640×400 and scaled to its box. Colours are the picture's, not the theme's.

const W = 640;
const H = 400;

const POLISHED_BACKDROP = "radial-gradient(40% 50% at 20% 14%, #4a3fa8aa, transparent 72%), radial-gradient(44% 52% at 86% 90%, #1f6f8baa, transparent 72%), #14122b";
const BAR_LINE = "1px solid #dcdfe3";
const EDGE = "1px solid #e3e6ea";
const SCREEN = "#1a1a1c";
const ROUND: CSSProperties = { borderRadius: "50%" };
const col = (gap: number): CSSProperties => ({ display: "flex", flexDirection: "column", gap });
const bar = (h: number, bg: string): CSSProperties => ({ height: h, flex: "none", display: "flex", alignItems: "center", gap: 8, padding: "0 9px", background: bg, borderBottom: BAR_LINE });

const Dots = () => (
  <span style={{ display: "flex", gap: 4 }}>
    {["#ee6a5f", "#f4be4f", "#61c554"].map((c) => (
      <i key={c} style={{ ...ROUND, width: 6, height: 6, background: c }} />
    ))}
  </span>
);

/** The app: a sidebar, a heading, three cards and four rows. */
const App = () => (
  <div style={{ flex: 1, display: "flex", background: "#fff", minHeight: 0, position: "relative" }}>
    <div style={{ ...col(8), width: 104, background: "#f6f7f9", borderRight: EDGE, padding: "12px 10px" }}>
      {[0, 1, 2, 3].map((i) => (
        <i key={i} style={{ height: 7, borderRadius: 4, background: i ? "#d5d9df" : "#4f46e5", width: i ? undefined : "60%" }} />
      ))}
    </div>
    <div style={{ ...col(11), flex: 1, padding: "14px 16px" }}>
      <b style={{ height: 11, width: "42%", borderRadius: 4, background: "#14181d" }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
        {[0, 1, 2].map((i) => (
          <u key={i} style={{ height: 44, borderRadius: 7, border: EDGE, background: "linear-gradient(#fff, #f6f7f9)" }} />
        ))}
      </div>
      <div style={col(7)}>
        {[0, 1, 2, 3].map((i) => (
          <s key={i} style={{ height: 20, borderRadius: 5, background: "#f0f2f5" }} />
        ))}
      </div>
    </div>
  </div>
);

function Window({ style, frame }: { style: Style; frame: Exclude<Frame, "laptop"> }) {
  // Polished floats its framed window on the backdrop; None fills the video in every style.
  const box: CSSProperties = style === "polished" && frame !== "none"
    ? { left: 32, right: 32, top: 18, bottom: 18, borderRadius: 10, boxShadow: "0 0 0 1px rgb(255 255 255 / 0.1), 0 22px 45px -15px rgb(0 0 0 / 0.7)" }
    : { inset: 0 };
  return (
    <div style={{ ...col(0), ...box, position: "absolute", overflow: "hidden", background: "#fff" }}>
      {frame === "browser" ? (
        <div style={bar(22, "#f0f1f3")}>
          <Dots />
          <span style={{ flex: 1, maxWidth: 210, height: 12, margin: "0 auto", borderRadius: 9, background: "#fff", border: BAR_LINE }} />
        </div>
      ) : null}
      {frame === "window" ? (
        <div style={bar(20, "#ececee")}>
          <Dots />
          <span style={{ width: 70, height: 5, borderRadius: 3, background: "#b9bec6", margin: "0 auto" }} />
        </div>
      ) : null}
      <App />
    </div>
  );
}

function Laptop() {
  return (
    <div style={{ position: "absolute", left: "50%", top: "50%", width: 520, transform: "translate(-50%, -50%)" }}>
      <div style={{ aspectRatio: "16 / 10", border: `9px solid ${SCREEN}`, borderRadius: "13px 13px 0 0", overflow: "hidden", position: "relative", display: "flex", background: "#fff" }}>
        <i style={{ position: "absolute", zIndex: 2, left: "50%", top: -1, width: 54, height: 8, marginLeft: -27, borderRadius: "0 0 6px 6px", background: SCREEN }} />
        <App />
      </div>
      <div style={{ height: 11, margin: "0 -28px", borderRadius: "0 0 12px 12px", background: "linear-gradient(#d4d7db, #9da2a9)" }} />
    </div>
  );
}

/** Fills its width at 8:5 (or `className`'s box). Decoration: the text next to it says what it is. */
export function FrameSample({ style, frame, className }: { style: Style; frame: Frame; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} aria-hidden="true" className={cn("relative aspect-[8/5] w-full shrink-0 overflow-hidden rounded-2xs bg-letterbox", className)}>
      {scale ? (
        <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${scale})`, transformOrigin: "0 0", overflow: "hidden", background: style === "polished" ? POLISHED_BACKDROP : "#000" }}>
          {frame === "laptop" ? <Laptop /> : <Window style={style} frame={frame} />}
        </div>
      ) : null}
    </div>
  );
}
