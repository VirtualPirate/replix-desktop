import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/components/ui/cn";

// Onboarding stage: a transparent, unclipped area holding one of three 3D
// scenes (the page draws the dot grid and light behind it). Scenes build
// their DOM once and animate by writing styles from a requestAnimationFrame
// loop (no React state per frame).

export const cl = (v: number) => Math.max(0, Math.min(1, v));
export const ea = (v: number) => (v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2);
export const lp = (a: number, b: number, e: number) => a + (b - a) * e;

/**
 * Scenes are designed for a 660 × 416 area and scale down to fit the stage.
 * The spec said 400, but at its peak the scan sheet rises ~205px above the
 * centre (it's translated up to z = 166), so 400 let it poke ~6px out of the
 * stage on short windows. 416 is that measurement plus a small margin.
 */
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
 * Runs `update` every frame while the scene is active, with t in seconds
 * since it became active (so each visit starts from t = 0). Paused while the
 * tab is hidden. With reduced motion there's no loop: one render at `stillT`.
 * `collect` finds the animated elements once; both functions must be stable.
 */
export function useScene<E>(active: boolean, stillT: number, collect: (root: HTMLElement) => E, update: (els: E, t: number, k: number) => void) {
  const root = useRef<HTMLDivElement>(null);
  const els = useRef<E | null>(null);
  const k = useContext(ScaleContext);
  const kRef = useRef(k);
  const activeRef = useRef(active);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    kRef.current = k;
    activeRef.current = active;
  }, [k, active]);

  // Inactive scenes still get their opening frame at the current scale, so
  // their hidden layers never sit unscaled outside the (unclipped) stage.
  // Only on mount and resize, so a scene fading out keeps its last frame.
  useEffect(() => {
    if (!activeRef.current && root.current) update((els.current ??= collect(root.current)), reduced ? stillT : 0, k);
  }, [k, reduced, stillT, collect, update]);

  useEffect(() => {
    if (!active || reduced) return;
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
  }, [active, reduced, collect, update]);

  // Reduced motion: a still frame, re-rendered when the stage resizes.
  useEffect(() => {
    if (active && reduced && root.current) update((els.current ??= collect(root.current)), stillT, k);
  }, [active, reduced, stillT, k, collect, update]);

  return root;
}

/** Wrapper for one scene: fills the stage and fades with the slide change. */
export function SceneRoot({ active, rootRef, children }: { active: boolean; rootRef: React.RefObject<HTMLDivElement | null>; children: ReactNode }) {
  return (
    <div ref={rootRef} className={cn("absolute inset-0 transition-opacity duration-(--rx-dur) ease-rx", active ? "opacity-100" : "opacity-0")}>
      {children}
    </div>
  );
}
