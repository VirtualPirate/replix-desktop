import { create } from "zustand";
import { persist } from "zustand/middleware";

// Window layout the user chose: app sidebar, workspace chat (the
// workspace's sidebar) and Tools (its inspector). Remembered per browser.
type Layout = {
  sidebar: boolean;
  chat: boolean;
  inspector: boolean;
  /** The sidebar as an overlay below lg. Not persisted. */
  drawer: boolean;
  /** Development: the 22px body rhythm overlay. Not persisted. */
  rhythm: boolean;
  toggle: (part: "sidebar" | "chat" | "inspector" | "drawer" | "rhythm", next?: boolean) => void;
};

export const useLayout = create<Layout>()(
  persist(
    (set) => ({
      sidebar: true,
      chat: true,
      inspector: true,
      drawer: false,
      rhythm: false,
      toggle: (part, next) => set((s) => ({ [part]: next ?? !s[part] })),
    }),
    {
      name: "rx-layout",
      partialize: (s) => ({ sidebar: s.sidebar, chat: s.chat, inspector: s.inspector }),
    },
  ),
);
