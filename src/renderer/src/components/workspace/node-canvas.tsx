import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";

// A dotted canvas that draws curved connectors between "nodes" (any child
// with data-node="id"). Positions are measured, so nodes can be laid out
// with ordinary CSS and still be wired together.

export type Edge = { from: string; to: string };

type Path = { d: string; x: number; y: number; key: string };

function measure(root: HTMLElement, edges: Edge[]): Path[] {
  const base = root.getBoundingClientRect();
  const rect = (id: string) => root.querySelector<HTMLElement>(`[data-node="${id}"]`)?.getBoundingClientRect();
  return edges.flatMap(({ from, to }) => {
    const a = rect(from);
    const b = rect(to);
    if (!a || !b) return [];
    const ax = a.left - base.left;
    const ay = a.top - base.top;
    const bx = b.left - base.left;
    const by = b.top - base.top;
    // Side-by-side: right edge → left edge. Stacked: bottom → top.
    const sideBySide = bx >= ax + a.width - 8;
    const x1 = sideBySide ? ax + a.width : ax + a.width / 2;
    const y1 = sideBySide ? ay + Math.min(a.height / 2, 120) : ay + a.height;
    const x2 = sideBySide ? bx : bx + b.width / 2;
    const y2 = sideBySide ? by + Math.min(b.height / 2, 120) : by;
    const d = sideBySide
      ? `M ${x1} ${y1} C ${x1 + (x2 - x1) * 0.5} ${y1}, ${x2 - (x2 - x1) * 0.5} ${y2}, ${x2} ${y2}`
      : `M ${x1} ${y1} C ${x1} ${y1 + (y2 - y1) * 0.5}, ${x2} ${y2 - (y2 - y1) * 0.5}, ${x2} ${y2}`;
    return [{ d, x: x1, y: y1, key: `${from}-${to}` }];
  });
}

export function NodeCanvas({ edges, children, className }: { edges: Edge[]; children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<Path[]>([]);
  const edgeKey = edges.map((e) => `${e.from}>${e.to}`).join();

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setPaths(measure(el, edges)));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.querySelectorAll("[data-node]").forEach((n) => ro.observe(n));
    const mo = new MutationObserver(() => {
      el.querySelectorAll("[data-node]").forEach((n) => ro.observe(n));
      update();
    });
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
    };
    // edges are compared by key to avoid re-measuring every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edgeKey]);

  return (
    <div ref={root} className={cn("relative", className)}>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full overflow-visible">
        {paths.map((p) => (
          <g key={p.key}>
            <path d={p.d} fill="none" stroke="var(--rx-edge)" strokeWidth="1.5" />
            <circle cx={p.x} cy={p.y} r="7" fill="var(--rx-bg)" stroke="var(--rx-edge)" strokeWidth="1.5" />
            <path d={`M ${p.x - 3} ${p.y} H ${p.x + 3} M ${p.x} ${p.y - 3} V ${p.y + 3}`} stroke="var(--rx-text)" strokeWidth="1.3" />
          </g>
        ))}
      </svg>
      {children}
    </div>
  );
}

/** A card on the canvas, with a small mono label above it. */
export function Node({
  id,
  label,
  children,
  className,
  active,
}: {
  id: string;
  label: string;
  children: ReactNode;
  className?: string;
  active?: boolean;
}) {
  return (
    <div className={cn("relative z-10 flex min-w-0 flex-col gap-sm", className)}>
      <span className="px-2xs font-mono text-footnote uppercase tracking-wider text-subtle">{label}</span>
      <div
        data-node={id}
        className={cn(
          "min-w-0 rounded-lg border bg-surface shadow-md",
          active ? "border-border-strong" : "border-border",
        )}
      >
        {children}
      </div>
    </div>
  );
}
