// Where focus goes when the control that had it goes away: a new page, a hidden pane, a removed card,
// a closing toast. Never to <body>, where a screen reader loses its place.

/** Focus is nowhere useful: on <body>, in an inert pane, or on something no longer shown. */
export function lost() {
  const a = document.activeElement;
  return !a || a === document.body || !!a.closest("[inert]") || !a.checkVisibility();
}

/** The page's main region, as after a page load. */
export function focusMain() {
  const main = document.getElementById("main");
  main?.setAttribute("tabindex", "-1");
  main?.focus({ preventScroll: true });
}

/** Wraps a pane or sidebar toggle: when it hides the focused control, focus moves to the toggle (its data-cmd). */
export const keepFocus = (cmd: string, toggle: () => void) => () => {
  toggle();
  requestAnimationFrame(() => lost() && document.querySelector<HTMLElement>(`[data-cmd="${cmd}"]`)?.focus());
};
