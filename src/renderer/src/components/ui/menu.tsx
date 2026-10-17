import { useId, useRef, useState, type ReactNode } from "react";
import { Check } from "@phosphor-icons/react/ssr";
import { cn } from "./cn";

// Menu: a trigger that opens a small list of actions, a popover in the top
// layer placed with CSS anchor positioning (.rx-menu: below the trigger, above
// when there's no room). Esc, outside clicks and Tab close it; arrows, Home and
// End move between items.
export function Menu({
  trigger,
  label,
  items,
  triggerClassName,
  header,
  footer,
  disabled = false,
  align,
  className,
}: {
  trigger: ReactNode;
  label: string;
  /** `description` is a line under the item's label; `checked` makes the items a single choice (radio items with a check); `tag` sits after the label. */
  items: { label: string; onSelect: () => void; icon?: ReactNode; danger?: boolean; description?: string; checked?: boolean; tag?: ReactNode }[];
  triggerClassName?: string;
  /** Non-interactive content above the items, e.g. a title. */
  header?: ReactNode;
  /** Non-interactive note below the items. */
  footer?: ReactNode;
  disabled?: boolean;
  /** An anchor name (e.g. "--composer") whose right edge the menu lines up with, instead of the trigger's. */
  align?: string;
  className?: string;
}) {
  const id = useId();
  const anchor = `--menu${id.replace(/\W/g, "")}`;
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);

  /** Focuses the item `dir` steps from the focused one (wrapping), or the first/last. */
  const moveFocus = (dir: 1 | -1 | "first" | "last") => {
    const els = [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const i = dir === "first" ? 0 : dir === "last" ? els.length - 1 : (els.indexOf(document.activeElement as HTMLElement) + dir + els.length) % els.length;
    els[i]?.focus();
  };
  const KEYS: Record<string, Parameters<typeof moveFocus>[0]> = { ArrowDown: 1, ArrowUp: -1, Home: "first", End: "last" };

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        style={{ anchorName: anchor }}
        className={cn("rounded-pill", triggerClassName)}
      >
        {trigger}
      </button>
      <ul
        ref={list}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onToggle={(e) => {
          setOpen(e.newState === "open");
          // The checked item, else the first.
          if (e.newState === "open") (list.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? list.current?.querySelector<HTMLElement>("[role^=menuitem]"))?.focus();
        }}
        onKeyDown={(e) => {
          if (!(e.key in KEYS)) return;
          e.preventDefault();
          moveFocus(KEYS[e.key]);
        }}
        // Focus leaving the menu (Tab) closes it.
        onBlur={(e) => !list.current?.contains(e.relatedTarget as Node) && list.current?.hidePopover()}
        style={{ positionAnchor: anchor, right: align && `anchor(${align} right)` }}
        className={cn("rx-menu w-(--rx-menu-w) max-w-[calc(100vw-16px)] rounded-md border border-border bg-surface p-xs text-text shadow-lg", className)}
      >
        {header ? (
          <li role="none" className="px-sm pb-2xs pt-xs text-caption font-semibold text-subtle">
            {header}
          </li>
        ) : null}
        {items.map((item) => (
          <li key={item.label} role="none">
            <button
              type="button"
              role={item.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={item.checked}
              tabIndex={-1}
              onClick={() => {
                list.current?.hidePopover();
                item.onSelect();
              }}
              className={cn(
                "flex min-h-(--rx-control-md) w-full items-center gap-sm rounded-xs px-sm text-left text-subheadline hover:bg-surface-muted focus-visible:bg-surface-muted pointer-coarse:min-h-(--rx-touch-target)",
                item.danger ? "text-danger" : "text-text",
                item.description && "items-start py-sm",
                item.checked && "bg-selected-fill",
              )}
            >
              {item.checked === undefined ? item.icon : <Check aria-hidden="true" weight="bold" className={cn("mt-2xs size-3.5 shrink-0", !item.checked && "opacity-0")} />}
              {item.description ? (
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
            </button>
          </li>
        ))}
        {footer ? (
          <li role="none" className="mt-xs border-t border-border px-sm pb-xs pt-sm text-footnote text-subtle">
            {footer}
          </li>
        ) : null}
      </ul>
    </>
  );
}
