import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "./cn";

// Dialog over a scrim, centred or as a side panel. Esc or a click on the
// scrim closes it, Tab stays inside, and focus goes back to whatever opened it.

const focusable = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  className,
  side = false,
  size = "md",
  width,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Slide in from the right edge instead of centring. */
  side?: boolean;
  /** Centred dialogs: sm for confirmations and forms, lg for big choices. */
  size?: "sm" | "md" | "lg";
  /** Exact max width (a token), overriding `size`. */
  width?: string;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    (el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>(focusable))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab" || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(focusable)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className={cn("fixed inset-0 z-50 bg-overlay backdrop-blur-[2px]", side ? "flex justify-end" : "grid place-items-center p-lg")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={box}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={side ? { x: 24, opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            animate={side ? { x: 0, opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={side ? { x: 24, opacity: 0 } : { opacity: 0, y: 4, scale: 0.99 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className={cn(
              "flex w-full flex-col overflow-hidden border border-border bg-surface shadow-lg",
              side ? "h-dvh max-w-(--rx-sheet-w) border-y-0 border-r-0" : cn("max-h-[calc(100dvh-2rem)] rounded-lg", size === "sm" ? "max-w-(--rx-dialog-sm-w)" : size === "lg" ? "max-w-(--rx-modal-lg-w)" : "max-w-(--rx-modal-w)"),
              className,
            )}
            style={width ? { maxWidth: width } : undefined}
          >
            <h2 id={titleId} className="shrink-0 px-xl pb-2xs pt-xl text-title3 font-semibold tracking-tight">
              {title}
            </h2>
            <div className="relative min-h-0 flex-1 overflow-y-auto px-xl py-md">{children}</div>
            {footer ? <div className="shrink-0 border-t border-border px-xl py-lg">{footer}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
