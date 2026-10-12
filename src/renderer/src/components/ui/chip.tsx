import type { ComponentProps } from "react";
import { cn } from "./cn";

// Tag: a static capsule (status, version).
export function Tag({ tone = "neutral", className, ...rest }: ComponentProps<"span"> & { tone?: "neutral" | "accent" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-2xs whitespace-nowrap rounded-pill px-md text-footnote font-medium",
        tone === "neutral" ? "bg-surface-muted text-muted" : "border border-selected-border bg-selected-fill text-text",
        className,
      )}
      {...rest}
    />
  );
}
