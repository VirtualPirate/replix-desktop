import { useEffect } from "react";
import { create } from "zustand";

// The app's menu bar. Every action that has a button also lives here as a
// command, grouped into macOS menus (Replix, File, Edit, View, Video, Go).
// AppCommands (app-shell.tsx) builds the list; the command menu (⌘K) shows it
// with the shortcuts and useShortcuts runs them.
//
// `mod` is Ctrl on Linux and Windows. Electron's default app menu owns ⌘W
// (Close Window, Ctrl+W elsewhere), so Close uses ⌥⌘W; New project keeps
// the prototype's ⌥⌘N to match.

export const MENUS = ["Replix", "File", "Edit", "View", "Video", "Go"] as const;

/**
 * `mod` is ⌘ on Apple platforms and Ctrl elsewhere. `ctrl` is ⌃ on Apple
 * platforms; elsewhere (where Ctrl is already `mod`) it becomes Alt.
 */
export type Keys = { key: string; mod?: boolean; ctrl?: boolean; alt?: boolean };

export type Command = {
  id: string;
  menu: (typeof MENUS)[number];
  label: string;
  keys?: Keys;
  run: () => void;
  /** Checked when the menu opens or the shortcut fires (e.g. "is the Download button on screen"). */
  when?: () => boolean;
  /** Runs while typing in a field too (mod shortcuts only). */
  global?: boolean;
};

export const useCommandMenu = create(() => ({ open: false }));

export const enabled = (c: Command) => !c.when || c.when();

export const isApple = () => /Mac/.test(navigator.platform);

/** "⌥⌘N" on Apple platforms, "Ctrl+Alt+N" elsewhere. */
export function shortcutLabel(k: Keys, apple = isApple()) {
  const key = k.key.toUpperCase();
  if (apple) return `${k.ctrl ? "⌃" : ""}${k.alt ? "⌥" : ""}${k.mod ? "⌘" : ""}${key}`;
  return [k.mod && "Ctrl", (k.alt || k.ctrl) && "Alt", key].filter(Boolean).join("+");
}

function matches(e: KeyboardEvent, k: Keys, apple: boolean) {
  // With ⌥ held macOS types a symbol (⌥N is "˜"): the physical key counts too.
  if ((e.key.toLowerCase() !== k.key && e.code !== `Key${k.key.toUpperCase()}`) || e.shiftKey) return false;
  if (apple) return e.metaKey === !!k.mod && e.ctrlKey === !!k.ctrl && e.altKey === !!k.alt;
  return e.ctrlKey === !!k.mod && e.altKey === !!(k.alt || k.ctrl) && !e.metaKey;
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** The one keydown listener for the commands' shortcuts. Plain keys never fire while typing; mod shortcuts do when the command is `global`. */
export function useShortcuts(commands: Command[]) {
  useEffect(() => {
    const apple = isApple();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const c = commands.find((c) => c.keys && matches(e, c.keys, apple) && enabled(c) && (!typing(e.target) || (c.keys.mod && c.global)));
      if (!c) return;
      e.preventDefault();
      c.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commands]);
}
