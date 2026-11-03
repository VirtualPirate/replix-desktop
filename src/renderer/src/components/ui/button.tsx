import { CircleNotch } from "@phosphor-icons/react/ssr";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

/** `cta` is the accent and reserved for the handful of key actions; `primary` is the monochrome solid. `gold-outline` is Upgrade to Pro only. */
type Variant = "primary" | "cta" | "secondary" | "ghost" | "destructive" | "gold-outline";
/**
 * HIG control sizes: `regular` (24px) for standard buttons, `large` (28px)
 * for prominent primary actions. On touch screens both grow to the 44px
 * touch target.
 */
type Size = "regular" | "large";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2xs whitespace-nowrap rounded-pill font-medium select-none " +
  "transition-[background-color,border-color,color,box-shadow,transform] duration-(--rx-dur) ease-rx " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-active text-on-active shadow-sm hover:bg-active/90",
  cta: "bg-accent text-on-accent shadow-sm hover:bg-accent-hover active:bg-accent-pressed",
  secondary: "border border-border-strong bg-transparent text-text hover:bg-surface-muted",
  ghost: "text-muted hover:text-text",
  destructive: "bg-danger text-text shadow-sm hover:brightness-110",
  "gold-outline": "border border-gold/55 text-gold hover:border-gold hover:bg-gold/12",
};

const touch = "pointer-coarse:min-h-(--rx-touch-target)";
const sizes: Record<Size, string> = {
  regular: `h-(--rx-control-md) px-md text-subheadline ${touch}`,
  large: `h-(--rx-control-lg) px-lg text-callout ${touch}`,
};

function buttonClasses(variant: Variant = "primary", size: Size = "regular", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type ButtonProps = ComponentProps<"button"> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
};

export function Button({
  variant = "primary",
  size = "regular",
  loading = false,
  loadingText,
  icon,
  className,
  children,
  disabled,
  type = "button",
  onClick,
  ...rest
}: ButtonProps) {
  return (
    // Loading is aria-disabled, not disabled: a focused button keeps focus while it works.
    <button
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={loading ? undefined : onClick}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {loading ? <CircleNotch aria-hidden="true" weight="bold" className="size-3.5 animate-spin" /> : icon}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}

type ButtonLinkProps = ComponentProps<"a"> & { href: string; variant?: Variant; size?: Size; icon?: ReactNode };

/** A link to a route ("/new"), styled as a button. */
export function ButtonLink({ href, variant = "primary", size = "regular", icon, className, children, ...rest }: ButtonLinkProps) {
  return (
    <a href={`#${href}`} className={buttonClasses(variant, size, className)} {...rest}>
      {icon}
      {children}
    </a>
  );
}

type IconButtonProps = ComponentProps<"button"> & {
  label: string;
  /** A filled "on" state, e.g. a panel that's showing. */
  active?: boolean;
};

/** 24×24, 44×44 on touch screens. */
export function IconButton({ label, active, className, children, type = "button", ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid size-(--rx-control-md) shrink-0 place-items-center rounded-pill transition-[background-color,color] duration-(--rx-dur) ease-rx disabled:pointer-events-none disabled:opacity-40 pointer-coarse:size-(--rx-touch-target)",
        active ? "bg-selected-fill text-text" : "text-muted hover:bg-surface-muted hover:text-text",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
