import { MagnifyingGlass } from "@phosphor-icons/react/ssr";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { enabled, MENUS, shortcutLabel, useCommandMenu, type Command } from "@/lib/commands";
import { cn } from "@/components/ui/cn";

// The menu bar, as a command menu (⌘K): a modal <dialog> listing every command
// under its macOS menu, with its shortcut. Type to filter, arrows to move,
// Return runs; Esc or a click outside closes it and focus goes back.

function Panel({ commands }: { commands: Command[] }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const d = dialog.current!;
    d.showModal();
    input.current?.focus();
    // Closing (not just removing) it gives focus back to the opener.
    return () => d.close();
  }, []);

  const q = query.trim().toLowerCase();
  const groups = MENUS.map((menu) => ({ menu, items: commands.filter((c) => c.menu === menu && (!q || `${c.menu} ${c.label}`.toLowerCase().includes(q))) })).filter((g) => g.items.length);
  const flat = groups.flatMap((g) => g.items);
  // The selection only lands on commands that can run; typing a command's exact name selects it.
  const runnable = flat.filter(enabled);
  const exact = runnable.findIndex((c) => c.label.toLowerCase() === q);
  const current = Math.max(0, flat.indexOf(runnable[active < 0 ? Math.max(0, exact) : Math.min(active, runnable.length - 1)]));

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current, listId]);

  const run = (c: Command | undefined) => {
    if (!c || !enabled(c)) return;
    // Focus is back on the page before the command runs.
    dialog.current!.close();
    c.run();
  };

  return (
    <dialog
      ref={dialog}
      closedby="any"
      aria-label="Commands"
      onClose={() => useCommandMenu.setState({ open: false })}
      className="rx-dialog mx-auto mt-[12vh] max-h-[min(70vh,560px)] w-[calc(100%-2*var(--rx-space-lg))] max-w-(--rx-command-w) flex-col overflow-hidden rounded-md border border-border-strong bg-surface p-0 text-text shadow-lg open:flex"
    >
      <div className="flex shrink-0 items-center gap-sm border-b border-border px-lg">
        <MagnifyingGlass aria-hidden="true" weight="bold" className="size-4 text-subtle" />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={runnable.length ? `${listId}-${current}` : undefined}
          aria-label="Search commands"
          placeholder="Search commands"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n = runnable.length || 1;
              setActive((runnable.indexOf(flat[current]) + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(flat[current]);
            } else if (e.key === "Tab") {
              e.preventDefault();
            }
          }}
          className="no-ring h-12 min-w-0 flex-1 bg-transparent text-body text-text placeholder:text-subtle"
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
              const off = !enabled(c);
              return (
                <div
                  key={c.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current && !off}
                  aria-disabled={off || undefined}
                  onPointerMove={() => !off && setActive(runnable.indexOf(c))}
                  onClick={() => run(c)}
                  className={cn(
                    "flex min-h-(--rx-control-md) cursor-default items-center gap-sm rounded-xs px-sm text-subheadline text-text pointer-coarse:min-h-(--rx-touch-target)",
                    i === current && !off && "bg-selected-fill",
                    off && "opacity-50",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.keys ? <kbd className="shrink-0 font-sans text-footnote text-muted">{shortcutLabel(c.keys)}</kbd> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </dialog>
  );
}

export function CommandMenu({ commands }: { commands: Command[] }) {
  return useCommandMenu((s) => s.open) ? <Panel commands={commands} /> : null;
}
