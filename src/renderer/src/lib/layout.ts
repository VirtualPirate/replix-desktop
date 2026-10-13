import { create } from "zustand";
import { persist } from "zustand/middleware";

// Window layout the user chose: app sidebar, workspace chat (the
// workspace's sidebar) and Tools (its inspector). Remembered per browser.
type Layout = {
  sidebar: boolean;
  chat: boolean;
  inspector: boolean;
  toggle: (part: "sidebar" | "chat" | "inspector", next?: boolean) => void;
};

export const useLayout = create<Layout>()(
  persist(
    (set) => ({
      sidebar: true,
      chat: true,
      inspector: true,
      toggle: (part, next) => set((s) => ({ [part]: next ?? !s[part] })),
    }),
    { name: "rx-layout" },
  ),
);
