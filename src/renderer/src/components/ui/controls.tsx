import { motion } from "motion/react";
import { cn } from "./cn";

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
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  /** solid: page-level choices (active = solid white). subtle: dense panels (active = raised neutral). */
  tone?: "solid" | "subtle";
  /** Fill the width, items equal. */
  stretch?: boolean;
  className?: string;
}) {
  const subtle = tone === "subtle";
  return (
    <div role="radiogroup" aria-label={label} className={cn(stretch ? "flex w-full" : "inline-flex", "bg-surface-muted", subtle ? "rounded-xs" : "rounded-pill", "p-inset", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const i = options.findIndex((x) => x.value === o.value);
              const next = options[(i + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length];
              onChange(next.value);
              (e.currentTarget.parentElement?.children[options.indexOf(next)] as HTMLElement | undefined)?.focus();
            }}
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
