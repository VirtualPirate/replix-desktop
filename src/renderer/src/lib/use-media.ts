import { useSyncExternalStore } from "react";

/** Live media query. On the server (and the first client render) it's `fallback`. */
export function useMedia(query: string, fallback = true) {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => fallback,
  );
}

/** The lg breakpoint: the sidebar and inspector sit beside the content from here up. */
export const DESKTOP = "(min-width: 64rem)";
