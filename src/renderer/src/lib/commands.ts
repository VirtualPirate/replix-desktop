import { useEffect, useRef } from "react";
import { create } from "zustand";

// The app's menu bar. Every action that has a button also lives here as a
// command, grouped into macOS menus (Replix, File, Edit, View, Video, Go,
// Help). The command menu (⌘K) lists them with their shortcuts, and one
// keydown listener runs the shortcuts.
//
// A browser keeps a few shortcuts for itself and never passes them to the
// page: ⌘N, ⇧⌘N, ⌘T and ⌘W (Ctrl on Windows). New project uses ⌥⌘N and
// Close uses ⌥⌘W instead; in a desktop wrapper they could move to ⌘N/⌘W.

export type Menu = "Replix" | "File" | "Edit" | "View" | "Video" | "Go" | "Help";
export const MENUS: Menu[] = ["Replix", "File", "Edit", "View", "Video", "Go", "Help"];

/**
 * `mod` is ⌘ on Apple platforms and Ctrl elsewhere. `ctrl` is ⌃ on Apple
 * platforms; elsewhere (where Ctrl is already `mod`) it becomes Alt.
 */
export type Keys = { key: string; mod?: boolean; ctrl?: boolean; alt?: boolean; shift?: boolean };

export type Command = {
  id: string;
  menu: Menu;
  label: string;
  keys?: Keys;
  run: () => void;
  disabled?: boolean;
  /** Checked when the menu opens or the shortcut fires (e.g. "is the Download button on screen"). */
  when?: () => boolean;
  /** Shown as a check mark (View > Sidebar etc.). */
  checked?: boolean;
  /** Runs while typing in a field too (mod shortcuts only). */
  global?: boolean;
};

type Registry = {
  sources: Record<string, Command[]>;
  open: boolean;
  set: (source: string, commands: Command[] | null) => void;
  setOpen: (open: boolean) => void;
};

export const useCommandRegistry = create<Registry>((set) => ({
  sources: {},
  open: false,
  set: (source, commands) =>
    set((s) => {
      const sources = { ...s.sources };
      if (commands) sources[source] = commands;
      else delete sources[source];
      return { sources };
    }),
  setOpen: (open) => set({ open }),
}));

export const isEnabled = (c: Command) => !c.disabled && (!c.when || c.when());

export function allCommands(sources: Record<string, Command[]>) {
  const seen = new Set<string>();
  // Later sources (the page) override earlier ones (the app) by id.
  return Object.values(sources)
    .reverse()
    .flat()
    .filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
}

/** Registers a screen's commands while it's mounted. `commands` may change every render. */
export function useCommands(source: string, commands: Command[]) {
  const set = useCommandRegistry((s) => s.set);
  const latest = useRef(commands);
  const signature = commands.map((c) => `${c.id}:${c.label}:${c.disabled ? 1 : 0}:${c.checked ? 1 : 0}`).join("|");
  useEffect(() => {
    latest.current = commands;
  });
  useEffect(() => {
    // Wrap run so the registry always calls the latest closure.
    const find = (id: string) => latest.current.find((x) => x.id === id);
    set(
      source,
      latest.current.map((c) => ({
        ...c,
        run: () => find(c.id)?.run(),
        when: c.when ? () => find(c.id)?.when?.() ?? false : undefined,
      })),
    );
  }, [set, source, signature]);
  useEffect(() => () => set(source, null), [set, source]);
}

export const isApple = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** "⌥⌘N" on Apple platforms, "Ctrl+Alt+N" elsewhere. */
export function shortcutLabel(k: Keys, apple = isApple()) {
  const key = k.key === "Enter" ? (apple ? "↩" : "Enter") : k.key === "," ? "," : k.key === "/" ? "/" : k.key === "\\" ? "\\" : k.key.length === 1 ? k.key.toUpperCase() : k.key;
  if (apple) return `${k.ctrl ? "⌃" : ""}${k.alt ? "⌥" : ""}${k.shift ? "⇧" : ""}${k.mod ? "⌘" : ""}${key}`;
  return [k.mod && "Ctrl", (k.alt || k.ctrl) && "Alt", k.shift && "Shift", key].filter(Boolean).join("+");
}

export function matches(e: KeyboardEvent, k: Keys, apple = isApple()) {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // Shifted punctuation (⇧⌘/ types "?"): compare the physical key instead.
  const code = e.code.startsWith("Key") ? e.code.slice(3).toLowerCase() : e.code.startsWith("Digit") ? e.code.slice(5) : null;
  const want = k.key.length === 1 ? k.key.toLowerCase() : k.key;
  const keyOk = key === want || code === want || (want === "/" && e.code === "Slash") || (want === "," && e.code === "Comma");
  if (!keyOk || !!e.shiftKey !== !!k.shift) return false;
  if (apple) return e.metaKey === !!k.mod && e.ctrlKey === !!k.ctrl && e.altKey === !!k.alt;
  return e.ctrlKey === !!k.mod && e.altKey === !!(k.alt || k.ctrl) && !e.metaKey;
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** The one keydown listener for every registered shortcut. Mount once. */
export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const commands = allCommands(useCommandRegistry.getState().sources);
      const apple = isApple();
      for (const c of commands) {
        if (!c.keys || c.disabled || !matches(e, c.keys, apple)) continue;
        if (c.when && !c.when()) continue;
        // Plain keys never fire while typing; mod shortcuts do when the command allows it.
        if (typing(e.target) && !(c.keys.mod && c.global)) continue;
        e.preventDefault();
        c.run();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
