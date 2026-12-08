import { Fragment, useId, useRef, useState, type ReactNode } from "react";
import { Check } from "@phosphor-icons/react/ssr";
import { cn } from "./cn";

// Menu: a trigger that opens a small list of actions, a popover in the top
// layer placed with CSS anchor positioning (.rx-menu: below the trigger, above
// when there's no room). Esc, outside clicks and Tab close it; arrows, Home and
// End move between items, also from a control under the header (a radio group there keeps Left/Right). Only the
// items are the menu: with controls, the popover is a dialog that holds them and the menu. An item can start a
// section (a heading over it) or sit under a divider, with a note above. A disabled item is greyed and skipped.
export function Menu({
  trigger,
  label,
  items,
  triggerClassName,
  header,
  controls,
  footer,
  disabled = false,
  align,
  alignLeft,
  className,
  onOpenChange,
}: {
  trigger: ReactNode;
  label: string;
  /** `description` is a line under the item's label; `checked` makes the items a single choice (radio items with a check); `tag` sits after the label.
   *  `picture` takes the check's place (the check then follows the label, which is semibold; both lines truncate). `section`: a heading above
   *  the item; `divider`: a line above it, `note` a line of text above that; `shortcut` sits at the right. */
  items: {
    label: string;
    onSelect: () => void;
    icon?: ReactNode;
    danger?: boolean;
    description?: string;
    checked?: boolean;
    tag?: ReactNode;
    picture?: ReactNode;
    section?: string;
    divider?: boolean;
    note?: string;
    shortcut?: string;
    disabled?: boolean;
  }[];
  triggerClassName?: string;
  /** Non-interactive content above the items, e.g. a title. */
  header?: ReactNode;
  /** Controls under the header that aren't items, e.g. a Segmented that filters them. The trigger then opens a dialog. */
  controls?: ReactNode;
  /** Non-interactive note below the items. */
  footer?: ReactNode;
  disabled?: boolean;
  /** An anchor name (e.g. "--composer") whose right edge the menu lines up with, instead of the trigger's. */
  align?: string;
  /** The same, for the left edge. */
  alignLeft?: string;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  const id = useId();
  const anchor = `--menu${id.replace(/\W/g, "")}`;
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  /** Focuses the item `dir` steps from the focused one (wrapping), or the first/last. From a control: the first/last. */
  const moveFocus = (dir: 1 | -1 | "first" | "last") => {
    const els = [...(pop.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not(:disabled)") ?? [])];
    const at = els.indexOf(document.activeElement as HTMLElement);
    const i = dir === "first" || (at < 0 && dir === 1) ? 0 : dir === "last" || at < 0 ? els.length - 1 : (at + dir + els.length) % els.length;
    els[i]?.focus();
  };
  const KEYS: Record<string, Parameters<typeof moveFocus>[0]> = { ArrowDown: 1, ArrowUp: -1, Home: "first", End: "last" };

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={label}
        aria-haspopup={controls ? "dialog" : "menu"}
        aria-expanded={open}
        disabled={disabled}
        style={{ anchorName: anchor }}
        className={cn("rounded-pill", triggerClassName)}
      >
        {trigger}
      </button>
      <div
        ref={pop}
        id={id}
        popover="auto"
        role={controls ? "dialog" : undefined}
        aria-label={controls ? label : undefined}
        onToggle={(e) => {
          setOpen(e.newState === "open");
          onOpenChange?.(e.newState === "open");
          // The checked item, else the first, else (no items) the first control.
          const l = pop.current;
          if (e.newState === "open")
            (l?.querySelector<HTMLElement>("[role=menuitemradio][aria-checked=true]:not(:disabled)") ?? l?.querySelector<HTMLElement>("[role^=menuitem]:not(:disabled)") ?? l?.querySelector<HTMLElement>("[tabindex='0']"))?.focus();
        }}
        // Capture: before a control's own arrow keys (arrowKeys skips a handled key).
        onKeyDownCapture={(e) => {
          if (!(e.key in KEYS)) return;
          e.preventDefault();
          moveFocus(KEYS[e.key]);
        }}
        // Focus leaving the menu (Tab) closes it.
        onBlur={(e) => !pop.current?.contains(e.relatedTarget as Node) && pop.current?.hidePopover()}
        style={{ positionAnchor: anchor, ...(alignLeft ? { left: `anchor(${alignLeft} left)`, right: "auto" } : { right: align && `anchor(${align} right)` }) }}
        className={cn("rx-menu w-(--rx-menu-w) max-w-[calc(100vw-16px)] rounded-md border border-border bg-surface p-xs text-text shadow-lg", className)}
      >
        {header ? <p className="px-sm pb-2xs pt-xs text-caption font-semibold text-subtle">{header}</p> : null}
        {controls}
        {items.length ? (
          <ul role="menu" aria-label={label}>
            {items.map((item) => (
              <Fragment key={item.label}>
                {item.note ? (
                  <li role="none" className="px-sm py-xs text-footnote text-subtle">
                    {item.note}
                  </li>
                ) : null}
                {item.divider ? <li role="separator" className="my-2xs border-t border-border" /> : null}
                {item.section ? (
                  <li role="none" className="px-sm pb-2xs pt-xs text-caption font-semibold text-subtle">
                    {item.section}
                  </li>
                ) : null}
                <li role="none">
                  <button
                    type="button"
                    role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                    aria-checked={item.checked}
                    tabIndex={-1}
                    disabled={item.disabled}
                    onClick={() => {
                      pop.current?.hidePopover();
                      item.onSelect();
                    }}
                    className={cn(
                      "flex min-h-(--rx-control-md) w-full items-center gap-sm rounded-xs px-sm text-left text-subheadline hover:bg-surface-muted focus-visible:bg-surface-muted pointer-coarse:min-h-(--rx-touch-target)",
                      item.danger ? "text-danger" : "text-text",
                      item.picture ? "py-xs" : item.description && "items-start py-sm",
                      item.checked && !item.picture && "bg-selected-fill",
                      "disabled:pointer-events-none disabled:opacity-45",
                    )}
                  >
                    {item.picture ?? (item.checked === undefined ? item.icon : <Check aria-hidden="true" weight="bold" className={cn("mt-2xs size-3.5 shrink-0", !item.checked && "opacity-0")} />)}
                    {item.picture ? (
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-xs font-semibold">
                          <span className="truncate">{item.label}</span>
                          {item.checked ? <Check aria-hidden="true" weight="bold" className="size-3 shrink-0" /> : null}
                        </span>
                        {item.description ? <span className="block truncate text-caption text-subtle">{item.description}</span> : null}
                      </span>
                    ) : item.description ? (
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-xs">
                          {item.label}
                          {item.tag}
                        </span>
                        <span className="block text-footnote text-subtle">{item.description}</span>
                      </span>
                    ) : item.tag ? (
                      <span className="flex flex-wrap items-center gap-xs">
                        {item.label}
                        {item.tag}
                      </span>
                    ) : (
                      item.label
                    )}
                    {item.shortcut ? <span className="tabular ml-auto pl-sm font-mono text-footnote text-subtle">{item.shortcut}</span> : null}
                  </button>
                </li>
              </Fragment>
            ))}
          </ul>
        ) : null}
        {footer ? <p className="mt-xs border-t border-border px-sm pb-xs pt-sm text-footnote text-subtle">{footer}</p> : null}
      </div>
    </>
  );
}
