import { AnimatePresence, motion } from "motion/react";
import { Check, MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { allCommands, isEnabled, MENUS, shortcutLabel, useCommandRegistry, type Command } from "@/lib/commands";
import { cn } from "@/components/ui/cn";

// The menu bar, as a command menu (⌘K): every command grouped under its
// macOS menu, with its shortcut. Type to filter, arrows to move, Return runs.

function Panel({ onClose }: { onClose: () => void }) {
  const sources = useCommandRegistry((s) => s.sources);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const q = query.trim().toLowerCase();
  const groups = useMemo(() => {
    const cmds = allCommands(sources)
      .filter((c) => !q || `${c.menu} ${c.label}`.toLowerCase().includes(q))
      .map((c) => ({ ...c, disabled: !isEnabled(c) }));
    return MENUS.map((menu) => ({ menu, items: cmds.filter((c) => c.menu === menu) })).filter((g) => g.items.length);
  }, [sources, q]);
  const flat = groups.flatMap((g) => g.items);
  const current = Math.min(active, Math.max(0, flat.length - 1));

  useEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => opener.current?.focus?.();
  }, []);
  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current, listId]);

  const run = (c: Command | undefined) => {
    if (!c || c.disabled) return;
    onClose();
    // After the menu has closed and focus is back on the page.
    window.setTimeout(() => c.run(), 0);
  };

  return (
    <motion.div
      className="fixed inset-0 z-[60] flex justify-center bg-overlay p-lg pt-[12vh]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Commands"
        initial={{ opacity: 0, y: -6, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex max-h-[min(70vh,560px)] w-full max-w-(--rx-command-w) flex-col self-start overflow-hidden rounded-md border border-border-strong bg-surface shadow-lg"
      >
        <div className="flex shrink-0 items-center gap-sm border-b border-border px-lg">
          <MagnifyingGlass aria-hidden="true" weight="bold" className="size-4 text-subtle" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={flat.length ? `${listId}-${current}` : undefined}
            aria-label="Search commands"
            placeholder="Search commands"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = flat.length || 1;
                setActive((current + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(flat[current]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              } else if (e.key === "Tab") {
                e.preventDefault();
              }
            }}
            className="h-12 min-w-0 flex-1 bg-transparent text-body text-text placeholder:text-subtle focus:outline-none focus-visible:outline-none"
          />
        </div>
        <div id={listId} role="listbox" aria-label="Commands" className="min-h-0 flex-1 overflow-y-auto p-xs">
          {flat.length === 0 ? <p className="px-sm py-md text-subheadline text-muted">No matching commands</p> : null}
          {groups.map((g) => (
            <div key={g.menu} role="group" aria-labelledby={`${listId}-${g.menu}`} className="pb-xs">
              <p id={`${listId}-${g.menu}`} className="px-sm pb-2xs pt-sm text-caption font-semibold text-subtle">
                {g.menu}
              </p>
              {g.items.map((c) => {
                const i = flat.indexOf(c);
                return (
                  <div
                    key={c.id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === current}
                    aria-disabled={c.disabled || undefined}
                    data-command={c.id}
                    onPointerMove={() => setActive(i)}
                    onClick={() => run(c)}
                    className={cn(
                      "flex min-h-(--rx-control-md) cursor-default items-center gap-sm rounded-xs px-sm text-subheadline pointer-coarse:min-h-(--rx-touch-target)",
                      i === current ? "bg-selected-fill text-text" : "text-text",
                      c.disabled && "opacity-50",
                    )}
                  >
                    <Check aria-hidden="true" weight="bold" className={cn("size-3.5 shrink-0", c.checked ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 flex-1 truncate">{c.label}</span>
                    {c.keys ? <kbd className="shrink-0 font-sans text-footnote text-muted">{shortcutLabel(c.keys)}</kbd> : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

export function CommandMenu() {
  const open = useCommandRegistry((s) => s.open);
  const setOpen = useCommandRegistry((s) => s.setOpen);
  return <AnimatePresence>{open ? <Panel onClose={() => setOpen(false)} /> : null}</AnimatePresence>;
}
