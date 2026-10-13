import { create } from "zustand";
import { persist } from "zustand/middleware";

// Window layout the user chose: app sidebar, workspace chat (the
// workspace's sidebar) and Tools (its inspector). Remembered per browser.
// Below 1000px the workspace shows one pane; that part isn't remembered.
export type Pane = "chat" | "preview" | "tools";
type Layout = {
  sidebar: boolean;
  chat: boolean;
  inspector: boolean;
  toggle: (part: "sidebar" | "chat" | "inspector", next?: boolean) => void;
  /** The pane shown below 1000px, and the one a toggle goes back to when it hides its own. */
  pane: Pane;
  back: Pane;
  show: (pane: Pane) => void;
  /** A toolbar toggle: shows its pane, or goes back to where the user came from. */
  flip: (pane: Pane) => void;
};

export const useLayout = create<Layout>()(
  persist(
    (set, get) => ({
      sidebar: true,
      chat: true,
      inspector: true,
      toggle: (part, next) => set((s) => ({ [part]: next ?? !s[part] })),
      pane: "preview",
      back: "preview",
      show: (pane) => set((s) => (pane === s.pane ? {} : { pane, back: s.pane })),
      flip: (pane) => {
        const s = get();
        s.show(s.pane !== pane ? pane : s.back === pane ? "preview" : s.back);
      },
    }),
    { name: "rx-layout", partialize: ({ sidebar, chat, inspector }) => ({ sidebar, chat, inspector }) },
  ),
);
