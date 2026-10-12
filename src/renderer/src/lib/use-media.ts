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

/** The lg breakpoint: the app sidebar sits beside the content from here up. */
export const DESKTOP = "(min-width: 64rem)";
/** The `wide` breakpoint (tokens.css): the workspace shows chat, preview and tools side by side from here up. */
export const WIDE = "(min-width: 62.5rem)";
