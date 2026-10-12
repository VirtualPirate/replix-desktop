import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/components/ui/cn";

// Onboarding stage: a transparent, unclipped area holding a 3D scene (the
// page draws the dot grid and light behind it). Scenes build
// their DOM once and animate by writing styles from a requestAnimationFrame
// loop (no React state per frame).

export const cl = (v: number) => Math.max(0, Math.min(1, v));
export const ea = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
export const lp = (a: number, b: number, e: number) => a + (b - a) * e;

/** Scenes are designed for a 660 × 416 area and scale down to fit the stage. */
const DESIGN_W = 660;
const DESIGN_H = 416;
const ScaleContext = createContext(1);

export function Stage({ className, children, ref }: { className?: string; children: ReactNode; ref?: RefObject<HTMLDivElement | null> }) {
  const own = useRef<HTMLDivElement>(null);
  const el = ref ?? own;
  const [k, setK] = useState(1);
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const ro = new ResizeObserver(([entry]) => setK(Math.min(1, entry.contentRect.width / DESIGN_W, entry.contentRect.height / DESIGN_H)));
    ro.observe(node);
    return () => ro.disconnect();
  }, [el]);
  return (
    <div ref={el} data-stage aria-hidden="true" className={cn("relative h-(--rx-onb-stage-h) w-full", className)}>
      <ScaleContext.Provider value={k}>{children}</ScaleContext.Provider>
    </div>
  );
}

/**
 * Runs `update` every frame, with t in seconds since mount. Paused while the
 * tab is hidden. With reduced motion there's no loop: one render at `stillT`.
 * `collect` finds the animated elements once; both functions must be stable.
 */
export function useScene<E>(stillT: number, collect: (root: HTMLElement) => E, update: (els: E, t: number, k: number) => void) {
  const root = useRef<HTMLDivElement>(null);
  const els = useRef<E | null>(null);
  const k = useContext(ScaleContext);
  const kRef = useRef(k);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    kRef.current = k;
  }, [k]);

  useEffect(() => {
    if (reduced) return;
    const run = (t: number) => root.current && update((els.current ??= collect(root.current)), t, kRef.current);
    let raf = 0;
    let t = 0;
    let last = 0;
    const frame = (now: number) => {
      t += (now - last) / 1000;
      last = now;
      run(t);
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) start();
    };
    run(0);
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [reduced, collect, update]);

  // Reduced motion: a still frame, re-rendered when the stage resizes.
  useEffect(() => {
    if (reduced && root.current) update((els.current ??= collect(root.current)), stillT, k);
  }, [reduced, stillT, k, collect, update]);

  return root;
}

/** Wrapper for the scene: fills the stage. */
export function SceneRoot({ rootRef, children }: { rootRef: React.RefObject<HTMLDivElement | null>; children: ReactNode }) {
  return (
    <div ref={rootRef} className="absolute inset-0">
      {children}
    </div>
  );
}
