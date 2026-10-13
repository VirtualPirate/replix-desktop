import { create } from "zustand";
import { focusMain } from "./focus";

let timer: number | undefined;

/** A toast going away with focus on its action (Undo) hands focus to the page. */
function release() {
  if (document.activeElement?.closest("[data-toast]")) focusMain();
}
const AFTER_LEAVE_MS = 3000;

export type ToastAction = { label: string; onClick: () => void };
type ToastState = {
  message: string | null;
  action: ToastAction | null;
  /** Shows a toast; with an action (e.g. Undo) it stays for 5 seconds. */
  show: (message: string, action?: ToastAction) => void;
  hide: () => void;
  /** It stays while the pointer or focus is on it (time to reach Undo), then closes a little later. */
  hold: () => void;
  leave: () => void;
};

export const useToast = create<ToastState>()((set) => ({
  message: null,
  action: null,
  show: (message, action) => {
    set({ message, action: action ?? null });
    window.clearTimeout(timer);
    timer = window.setTimeout(() => (release(), set({ message: null, action: null })), action ? 5000 : 2000);
  },
  hide: () => {
    window.clearTimeout(timer);
    release();
    set({ message: null, action: null });
  },
  hold: () => window.clearTimeout(timer),
  leave: () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => (release(), set({ message: null, action: null })), AFTER_LEAVE_MS);
  },
}));
