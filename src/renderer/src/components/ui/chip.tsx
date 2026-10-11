import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";
import type { ControlSize } from "./button";

// Chip: an interactive capsule (filter, suggestion, option).
// Tag: a static capsule (status, count, label).

type ChipProps = ComponentProps<"button"> & {
  selected?: boolean;
  icon?: ReactNode;
  /** HIG control sizes: regular 24px, large 28px (44px on touch screens). */
  size?: Exclude<ControlSize, "small">;
};

export function Chip({ selected, icon, size = "large", className, children, type = "button", ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-2xs whitespace-nowrap rounded-pill border font-medium",
        "transition-[background-color,border-color,color] duration-(--rx-dur) ease-rx active:scale-[0.98]",
        size === "regular" ? "h-(--rx-control-md) px-md text-subheadline" : "h-(--rx-control-lg) px-md text-subheadline",
        "pointer-coarse:min-h-(--rx-touch-target)",
        selected
          ? "border-selected-border bg-selected-fill text-text"
          : "border-border bg-surface text-text hover:border-border-strong hover:bg-surface-muted",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

type TagProps = ComponentProps<"span"> & {
  tone?: "neutral" | "accent" | "danger";
  icon?: ReactNode;
};

export function Tag({ tone = "neutral", icon, className, children, ...rest }: TagProps) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-2xs whitespace-nowrap rounded-pill px-md text-footnote font-medium",
        tone === "neutral" && "bg-surface-muted text-muted",
        tone === "accent" && "border border-selected-border bg-selected-fill text-text",
        tone === "danger" && "bg-danger-soft text-danger",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </span>
  );
}
