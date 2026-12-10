import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "./cn";

// A small dialog (confirmations and forms): a modal <dialog> in the top layer.
// Mount it to open it. Esc or a click outside closes it (onClose); focus starts
// on [data-autofocus] and goes back to whatever opened it. `describe`: the body is
// read out with the title (a confirmation's warning). `icon`: before the title, on its line.

export function Modal({ title, icon, onClose, children, footer, describe }: { title: string; icon?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; describe?: boolean }) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    // Closing (not just removing) it gives focus back to the opener.
    return () => d.close();
  }, []);

  return (
    <dialog
      ref={ref}
      closedby="any"
      aria-labelledby={titleId}
      aria-describedby={describe ? `${titleId}-body` : undefined}
      onClose={onClose}
      className="rx-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2*var(--rx-space-lg))] max-w-(--rx-dialog-sm-w) flex-col overflow-hidden rounded-lg border border-border bg-surface p-0 text-text shadow-lg open:flex"
    >
      <h2 id={titleId} className={cn("shrink-0 px-xl pb-2xs pt-xl text-title3 font-semibold tracking-tight", !!icon && "flex items-center gap-sm")}>
        {icon}
        {title}
      </h2>
      <div id={`${titleId}-body`} className="relative min-h-0 flex-1 overflow-y-auto px-xl py-md">{children}</div>
      {footer ? <div className="shrink-0 border-t border-border px-xl py-lg">{footer}</div> : null}
    </dialog>
  );
}
