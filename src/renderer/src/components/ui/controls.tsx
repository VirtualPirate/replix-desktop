import { motion } from "motion/react";
import { cn } from "./cn";
import type { ControlSize } from "./button";

// SwitchButton: the bare toggle. The knob glides on a spring; the track
// fills solid white when on. sm (28×16) for dense panels, md for forms.
export function SwitchButton({
  id,
  checked,
  onChange,
  label,
  size = "md",
}: {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Only when there's no visible <label htmlFor>. */
  label?: string;
  size?: "sm" | "md";
}) {
  const sm = size === "sm";
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "group flex shrink-0 items-center rounded-pill p-inset transition-colors duration-(--rx-dur-slow) ease-rx",
        sm ? "h-4 w-7" : "h-6 w-10",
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
          sm ? "size-3" : "size-5",
          checked ? "bg-bg" : "bg-text",
        )}
      />
    </button>
  );
}

// Segmented: a pill-shaped single-choice control (radiogroup). Its overall
// height is the HIG control size (segments sit 2px inside it).
const segmentH: Record<ControlSize, string> = {
  small: "h-[calc(var(--rx-control-sm)-2*var(--rx-space-inset))] text-footnote",
  regular: "h-[calc(var(--rx-control-md)-2*var(--rx-space-inset))] text-subheadline",
  large: "h-[calc(var(--rx-control-lg)-2*var(--rx-space-inset))] text-subheadline",
};
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "regular",
  mode = "radio",
  idPrefix,
  tone = "solid",
  stretch = false,
  className,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  size?: ControlSize;
  /** "tabs" renders a tablist; pair with panels whose id is `${idPrefix}-panel-${value}`. */
  mode?: "radio" | "tabs";
  idPrefix?: string;
  /** solid: page-level tabs (active = solid white). subtle: dense panels (active = raised neutral). */
  tone?: "solid" | "subtle";
  /** Fill the width, items equal. */
  stretch?: boolean;
  className?: string;
}) {
  const tabs = mode === "tabs";
  const subtle = tone === "subtle";
  return (
    <div role={tabs ? "tablist" : "radiogroup"} aria-label={label} className={cn(stretch ? "flex w-full" : "inline-flex", "bg-surface-muted", subtle ? "rounded-xs" : "rounded-pill", "p-inset", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role={tabs ? "tab" : "radio"}
            aria-checked={tabs ? undefined : active}
            aria-selected={tabs ? active : undefined}
            id={tabs && idPrefix ? `${idPrefix}-tab-${o.value}` : undefined}
            aria-controls={tabs && idPrefix ? `${idPrefix}-panel-${o.value}` : undefined}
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
              (tabs || stretch || subtle || size === "small") && "flex-1",
              segmentH[size],
              size === "small" || subtle ? "min-w-0 px-xs" : "whitespace-nowrap px-md",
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
