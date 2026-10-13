import { useSyncExternalStore } from "react";

/** Live media query. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const m = matchMedia(query);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
  );
}

/** The `wide` breakpoint (tokens.css): the workspace shows chat, preview and tools side by side from here up. */
export const WIDE = "(min-width: 62.5rem)";
