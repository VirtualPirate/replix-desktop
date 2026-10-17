import { motion } from "motion/react";
import type { KeyboardEvent } from "react";
import { cn } from "./cn";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Keys of a radiogroup or tablist (put it on the container): arrows, Home and End
 * focus and pick the next item. Items are the container's children with role
 * radio or tab; give the picked one tabIndex 0 and the rest -1.
 */
export function arrowKeys(e: KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.children].filter((el): el is HTMLElement => /^(radio|tab)$/.test(el.getAttribute("role") ?? ""));
  const i = items.indexOf(document.activeElement as HTMLElement);
  // A key the container's parent already handled (a menu's Up/Down) isn't the group's.
  if (e.defaultPrevented || i < 0 || (!(e.key in STEP) && e.key !== "Home" && e.key !== "End")) return;
  e.preventDefault();
  const next = items[e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + STEP[e.key] + items.length) % items.length];
  next.focus();
  next.click();
}

// SwitchButton: the bare toggle, 28×16 for dense panels. The knob glides on
// a spring; the track fills solid white when on.
export function SwitchButton({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "group flex shrink-0 items-center rounded-pill p-inset transition-colors duration-(--rx-dur-slow) ease-rx",
        "h-4 w-7",
        checked ? "justify-end bg-active" : "justify-start bg-surface-sunken hover:bg-border-strong",
      )}
    >
      {/* The press squeeze is CSS (the `scale` property), not Motion's whileTap:
          whileTap makes the knob focusable, which added a second tab stop. */}
      <motion.span
        layout
        aria-hidden="true"
        transition={{ type: "spring", stiffness: 700, damping: 38 }}
        className={cn(
          "block rounded-pill shadow-sm transition-[scale] duration-(--rx-dur-fast) group-active:scale-88",
          "size-3",
          checked ? "bg-bg" : "bg-text",
        )}
      />
    </button>
  );
}

// Segmented: a pill-shaped single-choice control (radiogroup), the HIG
// regular control size (segments sit 2px inside it). `value` null selects none.
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  tone = "solid",
  stretch = false,
  className,
}: {
  label: string;
  value: T | null;
  /** `name` is the accessible name when the label alone doesn't say it (e.g. "Aa"). */
  options: { value: T; label: string; name?: string }[];
  onChange: (v: T) => void;
  /** solid: page-level choices (active = solid white). subtle: dense panels (active = raised neutral). */
  tone?: "solid" | "subtle";
  /** Fill the width, items equal. */
  stretch?: boolean;
  className?: string;
}) {
  const subtle = tone === "subtle";
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={arrowKeys} className={cn(stretch ? "flex w-full" : "inline-flex", "bg-surface-muted", subtle ? "rounded-xs" : "rounded-pill", "p-inset", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.name}
            onClick={() => onChange(o.value)}
            tabIndex={active || (value === null && o === options[0]) ? 0 : -1}
            className={cn(
              "font-medium transition-[background-color,color,box-shadow] duration-(--rx-dur) ease-rx",
              subtle ? "rounded-2xs" : "rounded-pill",
              (stretch || subtle) && "flex-1",
              "h-[calc(var(--rx-control-md)-2*var(--rx-space-inset))] text-subheadline",
              subtle ? "min-w-0 px-xs" : "whitespace-nowrap px-md",
              "pointer-coarse:min-h-(--rx-touch-target)",
              active ? (subtle ? "bg-selected-fill text-text shadow-sm" : "bg-active text-on-active shadow-sm") : "text-muted hover:text-text",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
