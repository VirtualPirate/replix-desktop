import type { ComponentProps } from "react";
import { cn } from "./cn";

type CardProps = ComponentProps<"div"> & {
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
};

const pads = { none: "", sm: "p-lg", md: "p-2xl", lg: "p-3xl" };

export function Card({ padding = "md", interactive, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-surface shadow-sm",
        interactive && "transition-[border-color,box-shadow] duration-(--rx-dur) ease-rx hover:border-border-strong hover:shadow-md",
        pads[padding],
        className,
      )}
      {...rest}
    />
  );
}
