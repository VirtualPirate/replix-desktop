import { AnimatePresence, motion } from "motion/react";
import { Check, CircleNotch } from "@phosphor-icons/react/ssr";
import { useToast, type ToastAction } from "@/lib/toast";

// Small confirmation capsule, bottom centre. Announced politely. An action
// (like Undo) sits on the right. A sticky one (work in progress) spins instead of the check.
export function Toast({ message, action, onAction, sticky = false }: { message: string | null; action?: ToastAction | null; onAction?: () => void; sticky?: boolean }) {
  return (
    <div aria-live="polite" data-toast="" className="pointer-events-none fixed inset-x-0 bottom-2xl z-50 flex justify-center">
      <AnimatePresence>
        {message ? (
          <motion.div
            // One toast, updated in place: a replaced one never lingers with a focusable Undo.
            key="toast"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            onFocus={() => useToast.getState().hold()}
            onBlur={() => useToast.getState().leave()}
            onPointerEnter={() => useToast.getState().hold()}
            onPointerLeave={() => useToast.getState().leave()}
            className="pointer-events-auto inline-flex items-center gap-sm rounded-pill bg-text px-lg py-md text-subheadline font-medium text-surface shadow-lg"
          >
            {sticky ? <CircleNotch aria-hidden="true" weight="bold" className="size-4 animate-spin" /> : <Check aria-hidden="true" weight="bold" className="size-4" />}
            {message}
            {action ? (
              <button type="button" onClick={onAction} className="-my-2xs -mr-sm ml-2xs rounded-pill px-md py-2xs font-semibold text-bg underline underline-offset-4 transition-opacity duration-(--rx-dur) hover:opacity-70">
                {action.label}
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Renders whatever `useToast().show()` last set. Mount once per screen. */
export function ToastHost() {
  const message = useToast((s) => s.message);
  const action = useToast((s) => s.action);
  const sticky = useToast((s) => s.sticky);
  return (
    <Toast
      message={message}
      action={action}
      sticky={sticky}
      onAction={() => {
        action?.onClick();
        useToast.getState().hide();
      }}
    />
  );
}
