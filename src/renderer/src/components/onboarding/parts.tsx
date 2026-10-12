import type { CSSProperties, ReactNode } from "react";

// Parts of the onboarding scene.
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
