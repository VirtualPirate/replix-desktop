import type { CSSProperties, ReactNode } from "react";

// Scene parts shared by the onboarding scenes and the projects mini reel.
// Positions are in scene pixels from the world origin (the stage centre).

export const white = (a: number) => `rgba(255,255,255,${a})`;

// Scene parts. `part` marks elements the scene animates (found with [data-part]).
type Box = { x: number; y: number; w: number; h: number };
type PartProps = Box & { part?: string; style?: CSSProperties; children?: ReactNode };
const box = ({ x, y, w, h }: Box): CSSProperties => ({ left: x, top: y, width: w, height: h });

/** Frosted glass panel. */
export function Glass({ part, style, children, ...b }: PartProps) {
  return (
    <div data-part={part} className="onb-glass" style={{ ...box(b), ...style }}>
      {children}
    </div>
  );
}

/** Plain positioned block. */
export function Block({ part, style, children, ...b }: PartProps) {
  return (
    <div data-part={part} className="absolute" style={{ ...box(b), ...style }}>
      {children}
    </div>
  );
}

/** Skeleton text bar. */
export function Bar({ x, y, w, part }: { x: number; y: number; w: number; part?: string }) {
  return <div data-part={part} className="onb-bar" style={{ left: x, top: y, width: w }} />;
}

export const parts = (root: ParentNode, name: string) => [...root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)];
export const part = (root: ParentNode, name: string) => parts(root, name)[0];

const INDENT = [0, 1, 2, 1, 2, 0];

/** A glass code file: header strip and six indented skeleton lines. File i of a stack sits at z = i * 30px. */
export function CodeFile({ i }: { i: number }) {
  return (
    <Glass part="file" x={-90} y={-60} w={180} h={120} style={{ transform: `translate3d(0,0,${i * 30}px)` }}>
      <div className="absolute inset-x-0 top-0 h-4.5" style={{ borderBottom: `1px solid ${white(0.1)}` }} />
      {INDENT.map((d, k) => (
        <Bar key={k} x={12 + d * 12} y={28 + k * 14} w={40 + ((i * 37 + k * 53) % 90)} />
      ))}
    </Glass>
  );
}

/** The bright sheet that travels up through the code files. */
export function ScanSheet() {
  return (
    <div
      data-part="scan"
      className="absolute"
      style={{ left: -107, top: -75, width: 214, height: 150, border: `1px solid ${white(0.6)}`, borderRadius: 14, background: white(0.04), boxShadow: `0 0 28px ${white(0.18)}` }}
    />
  );
}

/** Start pose per merging screen: x, y, z, rotateX, rotateY. */
export const SA = [
  [-175, -62, -40, 10, 25],
  [165, -70, 30, -8, -22],
  [-150, 72, 60, 6, 16],
  [175, 78, -60, -6, -26],
];

/** Skeleton product screen, centred: window dots, sidebar, a heading bar, three cards and a wide block. */
export function Screen({ w, h, style }: { w: number; h: number; style?: CSSProperties }) {
  return (
    <Glass part="screen" x={-w / 2} y={-h / 2} w={w} h={h} style={style}>
      {[8, 16, 24].map((x) => (
        <Block key={x} x={x} y={7} w={4} h={4} style={{ borderRadius: "50%", background: white(0.3) }} />
      ))}
      <div className="absolute inset-x-0" style={{ top: 18, height: 1, background: white(0.1) }} />
      <div className="absolute" style={{ left: 8, top: 26, width: w * 0.22, bottom: 8, borderRadius: 6, background: white(0.07) }} />
      <Bar x={w * 0.3} y={28} w={w * 0.4} />
      {[0, 1, 2].map((i) => (
        <Block key={i} x={w * 0.3 + i * (w * 0.2 + 4)} y={42} w={w * 0.2} h={h * 0.28} style={{ borderRadius: 6, background: white(0.08) }} />
      ))}
      <div className="absolute" style={{ left: w * 0.3, right: 8, top: 42 + h * 0.28 + 8, bottom: 8, borderRadius: 6, background: white(0.05) }} />
    </Glass>
  );
}

/** Glass play button, 56px, centred. */
export function PlayButton() {
  return (
    <Glass part="play" x={-28} y={-28} w={56} h={56} style={{ borderRadius: "50%", opacity: 0, display: "grid", placeItems: "center" }}>
      <svg width="18" height="18" viewBox="0 0 18 18" style={{ opacity: 0.9 }}>
        <path d="M4 2l12 7-12 7z" fill="#fff" />
      </svg>
    </Glass>
  );
}

/** Play-scene frame contents: sidebar, sidebar bars, three cards and a wide block. */
export function FrameContent({ bars, children }: { bars: number[][]; children?: ReactNode }) {
  return (
    <>
      <div className="absolute inset-y-0 left-0" style={{ width: 70, background: white(0.05), borderRight: `1px solid ${white(0.08)}` }} />
      {bars.map(([x, y, w]) => (
        <Bar key={`${x}-${y}`} x={x} y={y} w={w} />
      ))}
      {children}
      <Block x={86} y={122} w={302} h={60} style={{ borderRadius: 8, background: white(0.05) }} />
    </>
  );
}
