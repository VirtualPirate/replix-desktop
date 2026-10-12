import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "@phosphor-icons/react/ssr";
import { cn } from "./cn";

// Menu: a trigger that opens a small list of actions. Esc and outside
// clicks close it; arrow keys move between items. `floating` positions the
// list against the viewport, for triggers inside scrolling containers.
export function Menu({
  trigger,
  label,
  items,
  floating = false,
  triggerClassName,
  header,
  footer,
  disabled = false,
  className,
}: {
  trigger: ReactNode;
  label: string;
  /** `description` is a line under the item's label; `checked` makes the items a single choice (radio items with a check). */
  items: { label: string; onSelect: () => void; icon?: ReactNode; danger?: boolean; description?: string; checked?: boolean }[];
  floating?: boolean;
  triggerClassName?: string;
  /** Non-interactive content above the items, e.g. a title. */
  header?: ReactNode;
  /** Non-interactive note below the items. */
  footer?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties | undefined>(undefined);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  // Keep the open list on screen: nudge it sideways (the `translate` property,
  // so it doesn't fight the open animation's transform) into an 8px margin.
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    el.style.translate = "";
    const left = el.getBoundingClientRect().left;
    const vw = document.documentElement.clientWidth;
    const margin = 8;
    let shift = 0;
    if (left + el.offsetWidth > vw - margin) shift = vw - margin - (left + el.offsetWidth);
    if (left + shift < margin) shift = margin - left;
    if (shift) el.style.translate = `${Math.round(shift)}px 0`;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    // The checked item, else the first.
    (list.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? list.current?.querySelector<HTMLElement>("[role^=menuitem]"))?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const moveFocus = (dir: 1 | -1) => {
    const els = [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    els[(i + dir + els.length) % els.length]?.focus();
  };

  const popup = (
        <AnimatePresence>
          {open ? (
            <motion.ul
              ref={list}
              id={menuId}
              role="menu"
              aria-label={label}
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              onKeyDown={(e) => {
                if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                e.preventDefault();
                moveFocus(e.key === "ArrowDown" ? 1 : -1);
              }}
              style={floating ? pos : undefined}
              className={cn(
                "z-50 w-(--rx-menu-w) max-w-[calc(100vw-16px)] rounded-md border border-border bg-surface p-xs shadow-lg",
                className,
                !floating && "absolute right-0 top-full mt-sm origin-top-right",
              )}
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
                      setOpen(false);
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
                        <span className="block">{item.label}</span>
                        <span className="block text-footnote text-subtle">{item.description}</span>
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
            </motion.ul>
          ) : null}
        </AnimatePresence>
  );

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        disabled={disabled}
        onClick={() => {
          if (floating && button.current) {
            // Open upwards when the trigger sits in the lower half of the screen.
            const r = button.current.getBoundingClientRect();
            const up = r.top > window.innerHeight / 2;
            setPos({
              position: "fixed",
              right: window.innerWidth - r.right,
              ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
            });
          }
          setOpen((o) => !o);
        }}
        className={cn("rounded-pill", triggerClassName)}
      >
        {trigger}
      </button>
      {/* Floating lists go to <body>: inside the trigger's stacking context (e.g. a timeline card) a sibling could paint over them. */}
      {floating ? createPortal(popup, document.body) : popup}
    </div>
  );
}
