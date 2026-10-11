import Link from "@/router/link";
import { CircleNotch } from "@phosphor-icons/react/ssr";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

/** `cta` is Orchid and reserved for the handful of key actions; `primary` is the monochrome solid. */
type Variant = "primary" | "cta" | "secondary" | "ghost" | "danger" | "destructive";
/**
 * HIG control sizes: `regular` (24px) for standard buttons, `large` (28px)
 * for prominent primary actions, `small` (20px) in dense panels. On touch
 * screens every size grows to the 44px touch target. `none` leaves height,
 * padding and type size to the caller's className.
 */
export type ControlSize = "small" | "regular" | "large";
type Size = ControlSize | "none";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2xs whitespace-nowrap rounded-pill font-medium select-none " +
  "transition-[background-color,border-color,color,box-shadow,transform] duration-(--rx-dur) ease-rx " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-active text-on-active shadow-sm hover:bg-active/90",
  cta: "bg-accent text-on-accent shadow-sm hover:bg-accent-hover active:bg-accent-pressed",
  secondary: "border border-border-strong bg-transparent text-text hover:bg-surface-muted",
  ghost: "text-muted hover:text-text",
  danger: "text-danger hover:bg-danger-soft",
  destructive: "bg-danger text-text shadow-sm hover:brightness-110",
};

const touch = "pointer-coarse:min-h-(--rx-touch-target)";
const sizes: Record<Size, string> = {
  small: `h-(--rx-control-sm) px-sm text-footnote ${touch}`,
  regular: `h-(--rx-control-md) px-md text-subheadline ${touch}`,
  large: `h-(--rx-control-lg) px-lg text-callout ${touch}`,
  none: "",
};

export function buttonClasses(variant: Variant = "primary", size: Size = "regular", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
  iconRight?: ReactNode;
};

export function Button({
  variant = "primary",
  size = "regular",
  loading = false,
  loadingText,
  icon,
  iconRight,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {loading ? <CircleNotch aria-hidden="true" weight="bold" className="size-3.5 animate-spin" /> : icon}
      {loading && loadingText ? loadingText : children}
      {!loading && iconRight}
    </button>
  );
}

type ButtonLinkProps = ComponentProps<typeof Link> & {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  iconRight?: ReactNode;
};

export function ButtonLink({ variant = "primary", size = "regular", icon, iconRight, className, children, ...rest }: ButtonLinkProps) {
  return (
    <Link className={buttonClasses(variant, size, className)} {...rest}>
      {icon}
      {children}
      {iconRight}
    </Link>
  );
}

type IconButtonProps = ComponentProps<"button"> & {
  label: string;
  /** small: 20×20 (dense panels), regular: 24×24. 44×44 on touch screens. */
  size?: "small" | "regular";
  variant?: "ghost" | "secondary" | "danger";
  /** Accent colour for an "on" state, e.g. a starred item. */
  active?: boolean;
};

export function IconButton({ label, size = "regular", variant = "ghost", active, className, children, type = "button", ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-pill transition-[background-color,color] duration-(--rx-dur) ease-rx disabled:pointer-events-none disabled:opacity-40",
        size === "small" ? "size-(--rx-control-sm)" : "size-(--rx-control-md)",
        "pointer-coarse:size-(--rx-touch-target)",
        variant === "ghost" && (active ? "bg-selected-fill text-text" : "text-muted hover:bg-surface-muted hover:text-text"),
        variant === "secondary" && "border border-border-strong bg-transparent text-text hover:bg-surface-muted",
        variant === "danger" && "text-muted hover:bg-danger-soft hover:text-danger",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
