import { create } from "zustand";

// Which ready-state dialog is open. Shared so the chat card's chips and the
// canvas's action cards open the same flows.

export type ReadyDialog = "sizes" | "share" | "watch" | "review";

export const useReadyUi = create<{ open: ReadyDialog | null; show: (d: ReadyDialog) => void; close: () => void }>()((set) => ({
  open: null,
  show: (open) => set({ open }),
  close: () => set({ open: null }),
}));
