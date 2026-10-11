import { create } from "zustand";

let timer: number | undefined;

export type ToastAction = { label: string; onClick: () => void };
type ToastState = {
  message: string | null;
  action: ToastAction | null;
  /** Shows a toast; with an action (e.g. Undo) it stays for 5 seconds. */
  show: (message: string, action?: ToastAction) => void;
  hide: () => void;
};

export const useToast = create<ToastState>()((set) => ({
  message: null,
  action: null,
  show: (message, action) => {
    set({ message, action: action ?? null });
    window.clearTimeout(timer);
    timer = window.setTimeout(() => set({ message: null, action: null }), action ? 5000 : 2000);
  },
  hide: () => {
    window.clearTimeout(timer);
    set({ message: null, action: null });
  },
}));
