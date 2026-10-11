import { CaretDown } from "@phosphor-icons/react/ssr";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";
import type { ControlSize } from "./button";

// Forms follow the macOS layout: a right-aligned label column (with the
// colon) and left-aligned controls, 8px between label and control, 12px
// between rows. <Form> is the grid; each <Field> is one row. In a narrow
// form (under 28rem) the label sits above its control instead.

/** The form grid. `dense` is the inspector variant (72px label column, small type). */
export function Form({ children, className, dense = false }: { children: ReactNode; className?: string; dense?: boolean }) {
  return (
    <div data-form={dense ? "dense" : ""} className={cn("@container/form flex flex-col gap-md", className)}>
      {children}
    </div>
  );
}

/** "Email" → "Email:"; labels that already end in punctuation keep it. */
function withColon(label: ReactNode) {
  return typeof label === "string" && !/[?:!.…]$/.test(label) ? (
    <>
      {label}
      <span aria-hidden="true">:</span>
    </>
  ) : (
    label
  );
}

function Label({ htmlFor, ...rest }: ComponentProps<"label">) {
  return htmlFor ? <label htmlFor={htmlFor} {...rest} /> : <span {...(rest as ComponentProps<"span">)} />;
}

/** The form's buttons, aligned with the controls (under the field column). */
export function FormActions({ children, className, dense = false }: { children: ReactNode; className?: string; dense?: boolean }) {
  return (
    <div
      className={cn(
        "grid gap-x-sm",
        dense ? "grid-cols-[var(--rx-panel-label-w)_minmax(0,1fr)]" : "grid-cols-[var(--rx-form-label-w)_minmax(0,1fr)] @max-md/form:grid-cols-1",
        className,
      )}
    >
      <span aria-hidden="true" className={dense ? undefined : "@max-md/form:hidden"} />
      <div className="flex flex-wrap items-center gap-sm">{children}</div>
    </div>
  );
}

/**
 * One form row: label right-aligned in the label column, the control (with
 * its hint or error under it) in the field column.
 */
export function Field({
  label,
  htmlFor,
  labelId,
  hint,
  error,
  optional,
  dense = false,
  align = "baseline",
  children,
  className,
}: {
  label: ReactNode;
  /** The control's id. Leave it out for a group (segmented, swatches) and pass `labelId` to label it. */
  htmlFor?: string;
  labelId?: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  /** Inspector row: 72px label column, 11px label. */
  dense?: boolean;
  /** `center` for controls without text (switches): the label centres on the 24px control, not on control + hint. */
  align?: "baseline" | "center";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-field=""
      className={cn(
        "grid gap-x-sm gap-y-2xs",
        align === "center" ? "items-start" : "items-baseline",
        dense ? "grid-cols-[var(--rx-panel-label-w)_minmax(0,1fr)]" : "grid-cols-[var(--rx-form-label-w)_minmax(0,1fr)] @max-md/form:grid-cols-1",
        className,
      )}
    >
      <Label
        htmlFor={htmlFor}
        id={labelId}
        data-form-label=""
        className={cn(
          "min-w-0 text-right",
          dense ? "truncate text-caption text-muted" : "text-subheadline font-medium text-text @max-md/form:text-left",
          align === "center" && "leading-(--rx-control-md)",
        )}
      >
        {withColon(label)}
        {optional ? <span className="ml-2xs block font-normal text-subtle @max-md/form:inline">optional</span> : null}
      </Label>
      <div className="flex min-w-0 flex-col gap-2xs">
        {children}
        {error ? (
          <p id={htmlFor ? `${htmlFor}-error` : undefined} className="text-footnote text-danger">
            {error}
          </p>
        ) : hint ? (
          <p id={htmlFor ? `${htmlFor}-hint` : undefined} className="text-footnote text-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

const base =
  "w-full border text-text placeholder:text-subtle " +
  "transition-[border-color,box-shadow] duration-(--rx-dur) ease-rx " +
  "focus:outline-none focus-visible:outline-none disabled:bg-surface-muted disabled:text-muted " +
  "pointer-coarse:min-h-(--rx-touch-target)";
const control = `${base} bg-surface shadow-sm focus:border-selected-border`;
// On frosted glass: a translucent well, and a neutral focus border (no accent glow).
const glass = `${base} bg-bg/50 focus:border-selected-border`;
// Dense side panels (Figma-style): a filled field, border only on hover and focus.
const panel = `${base} h-(--rx-control-md) rounded-xs border-transparent bg-surface-muted px-sm text-footnote hover:border-border-strong focus:border-selected-border`;

/** HIG field heights: small 20px, regular 24px, large 28px. */
const heights: Record<ControlSize, string> = {
  small: "h-(--rx-control-sm) text-footnote",
  regular: "h-(--rx-control-md) text-subheadline",
  large: "h-(--rx-control-lg) text-callout",
};

type Tone = "default" | "glass" | "panel";

type InputProps = Omit<ComponentProps<"input">, "size"> & {
  size?: ControlSize;
  leading?: ReactNode;
  trailing?: ReactNode;
  invalid?: boolean;
  tone?: Tone;
};

export function Input({ size = "regular", leading, trailing, invalid, tone = "default", className, ...rest }: InputProps) {
  return (
    <div className={cn("relative flex items-center", className)}>
      {leading ? (
        <span aria-hidden="true" className="pointer-events-none absolute left-sm flex text-subtle">
          {leading}
        </span>
      ) : null}
      <input
        aria-invalid={invalid || undefined}
        className={cn(
          tone === "panel"
            ? cn(panel, invalid && "border-danger")
            : cn(
                tone === "glass" ? glass : control,
                "rounded-xs",
                heights[size],
                // Leading icon (16px) sits at 8px; text starts 8px after it.
                leading ? "pl-3xl" : "pl-sm",
                trailing ? "pr-3xl" : "pr-sm",
                invalid ? "border-danger" : tone === "glass" ? "border-glass-border" : "border-border",
              ),
        )}
        {...rest}
      />
      {trailing ? <span className="absolute right-2xs flex">{trailing}</span> : null}
    </div>
  );
}

type TextareaProps = ComponentProps<"textarea"> & { invalid?: boolean; tone?: "default" | "panel" };

export function Textarea({ invalid, tone = "default", className, ...rest }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(
        tone === "panel"
          ? cn(base, "resize-none rounded-xs border-transparent bg-surface-muted px-sm py-xs text-footnote hover:border-border-strong focus:border-selected-border")
          : cn(control, "resize-none rounded-sm px-sm py-xs text-body"),
        invalid ? "border-danger" : tone === "panel" ? "" : "border-border",
        className,
      )}
      {...rest}
    />
  );
}

type SelectProps = Omit<ComponentProps<"select">, "size"> & { leading?: ReactNode; size?: ControlSize; tone?: "default" | "panel" };

export function Select({ leading, size = "regular", tone = "default", className, children, ...rest }: SelectProps) {
  return (
    <div className={cn("relative flex items-center", className)}>
      {leading ? (
        <span aria-hidden="true" className="pointer-events-none absolute left-sm flex text-subtle">
          {leading}
        </span>
      ) : null}
      <select
        className={cn(
          tone === "panel"
            ? cn(panel, "appearance-none pr-2xl")
            : cn(control, "appearance-none rounded-xs border-border pr-2xl", heights[size], leading ? "pl-3xl" : "pl-sm"),
        )}
        {...rest}
      >
        {children}
      </select>
      <CaretDown aria-hidden="true" weight="bold" className="pointer-events-none absolute right-sm size-3 text-subtle" />
    </div>
  );
}
