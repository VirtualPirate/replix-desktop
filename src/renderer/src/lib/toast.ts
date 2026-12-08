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
  /** Work in progress (a style being made): it stays until hidden or replaced, with a spinner for the check. */
  sticky: boolean;
  /** Shows a toast; with an action (e.g. Undo) it stays for 5 seconds, `sticky` until hidden or replaced. */
  show: (message: string, action?: ToastAction, opts?: { sticky?: boolean }) => void;
  hide: () => void;
  /** It stays while the pointer or focus is on it (time to reach Undo), then closes a little later. */
  hold: () => void;
  leave: () => void;
};

export const useToast = create<ToastState>()((set, get) => ({
  message: null,
  action: null,
  sticky: false,
  show: (message, action, opts) => {
    const sticky = !!opts?.sticky;
    set({ message, action: action ?? null, sticky });
    window.clearTimeout(timer);
    if (!sticky) timer = window.setTimeout(() => (release(), set({ message: null, action: null })), action ? 5000 : 2000);
  },
  hide: () => {
    window.clearTimeout(timer);
    release();
    set({ message: null, action: null, sticky: false });
  },
  hold: () => window.clearTimeout(timer),
  leave: () => {
    if (get().sticky) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => (release(), set({ message: null, action: null })), AFTER_LEAVE_MS);
  },
}));
