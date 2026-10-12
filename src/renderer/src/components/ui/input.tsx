import { CaretDown } from "@phosphor-icons/react/ssr";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

// Forms follow the macOS layout: a right-aligned label column (with the
// colon) and left-aligned controls, 8px between label and control, 12px
// between rows. <Form> is the grid; each <Field> is one row. In a narrow
// form (under 28rem) the label sits above its control instead.

/** The form grid. */
export function Form({ children }: { children: ReactNode }) {
  return <div className="@container/form flex flex-col gap-md">{children}</div>;
}

/** "Email" → "Email:"; labels that already end in punctuation keep it. */
function withColon(label: string) {
  return /[?:!.…]$/.test(label) ? (
    label
  ) : (
    <>
      {label}
      <span aria-hidden="true">:</span>
    </>
  );
}

function Label({ htmlFor, ...rest }: ComponentProps<"label">) {
  return htmlFor ? <label htmlFor={htmlFor} {...rest} /> : <span {...(rest as ComponentProps<"span">)} />;
}

/** One form row: label right-aligned in the label column, the control in the field column. */
export function Field({
  label,
  htmlFor,
  dense = false,
  children,
}: {
  label: string;
  /** The control's id. Leave it out for a group (segmented, swatches). */
  htmlFor?: string;
  /** Inspector row: 72px label column, 11px label, no colon. */
  dense?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid items-baseline gap-x-sm gap-y-2xs",
        dense ? "grid-cols-[var(--rx-panel-label-w)_minmax(0,1fr)]" : "grid-cols-[var(--rx-form-label-w)_minmax(0,1fr)] @max-md/form:grid-cols-1",
      )}
    >
      <Label
        htmlFor={htmlFor}
        className={cn("min-w-0 text-right", dense ? "truncate text-caption text-muted" : "text-subheadline font-medium text-text @max-md/form:text-left")}
      >
        {dense ? label : withColon(label)}
      </Label>
      <div className="flex min-w-0 flex-col gap-2xs">{children}</div>
    </div>
  );
}

const base =
  "w-full border text-text placeholder:text-subtle " +
  "transition-[border-color,box-shadow] duration-(--rx-dur) ease-rx " +
  "focus:outline-none focus-visible:outline-none disabled:bg-surface-muted disabled:text-muted " +
  "pointer-coarse:min-h-(--rx-touch-target)";
const control = `${base} h-(--rx-control-md) rounded-xs border-border bg-surface text-subheadline shadow-sm focus:border-selected-border`;
// Dense side panels (Figma-style): a filled field, border only on hover and focus.
const panel = `${base} h-(--rx-control-md) rounded-xs border-transparent bg-surface-muted px-sm text-footnote hover:border-border-strong focus:border-selected-border`;

export function Input({ leading, className, ...rest }: ComponentProps<"input"> & { leading?: ReactNode }) {
  return (
    <div className={cn("relative flex items-center", className)}>
      {leading ? (
        <span aria-hidden="true" className="pointer-events-none absolute left-sm flex text-subtle">
          {leading}
        </span>
      ) : null}
      {/* A leading icon (16px) sits at 8px; text starts 8px after it. */}
      <input className={cn(control, "pr-sm", leading ? "pl-3xl" : "pl-sm")} {...rest} />
    </div>
  );
}

export function Select({ tone = "default", className, children, ...rest }: ComponentProps<"select"> & { tone?: "default" | "panel" }) {
  return (
    <div className={cn("relative flex items-center", className)}>
      <select className={cn(tone === "panel" ? panel : cn(control, "pl-sm"), "appearance-none pr-2xl")} {...rest}>
        {children}
      </select>
      <CaretDown aria-hidden="true" weight="bold" className="pointer-events-none absolute right-sm size-3 text-subtle" />
    </div>
  );
}
