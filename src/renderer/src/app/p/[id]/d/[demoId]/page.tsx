import { useEffect, useLayoutEffect, useRef } from "react";
import type { Demo, Project, ToolsTab } from "@shared/types";
import { focusMain, keepFocus, lost } from "@/lib/focus";
import { useLayout, type Pane } from "@/lib/layout";
import { useStore } from "@/lib/store";
import { WIDE, useMedia } from "@/lib/use-media";
import { useDocumentTitle } from "@/lib/use-document-title";
import { WithDemo } from "@/components/app/page-state";
import { WorkspaceBar } from "@/components/workspace/workspace-bar";
import { ChatBar } from "@/components/workspace/chat-bar";
import { Preview } from "@/components/workspace/preview";
import { ToolsPanel } from "@/components/workspace/tools-panel";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/components/ui/cn";

// One demo's workspace: chat | preview | tools. Chat is the workspace's
// sidebar and Tools its inspector; both can be hidden (View menu, toolbar).
// Below the `wide` breakpoint (1000px) it shows one pane at a time.

const PANES: { value: Pane; label: string }[] = [
  { value: "chat", label: "Chat" },
  { value: "preview", label: "Preview" },
  { value: "tools", label: "Tools" },
];

function DemoWorkspace({ project, demo }: { project: Project; demo: Demo }) {
  const { pane, show, flip } = useLayout();
  const chatOpen = useLayout((s) => s.chat);
  const toolsOpen = useLayout((s) => s.inspector);
  const toggle = useLayout((s) => s.toggle);
  const setTab = useStore((s) => s.setTab);
  const wide = useMedia(WIDE);
  useDocumentTitle(`${demo.name} · ${project.name}`);
  // Narrowing the window shows the pane you're working in, and focus goes back where it was.
  // The CSS breakpoint can hide that pane (and blur it) before `wide` flips, so a blur
  // that leaves the element hidden keeps it.
  const focused = useRef<{ pane: Pane; el: HTMLElement } | null>(null);
  const track = (p: Pane) => ({
    onFocus: (e: React.FocusEvent<HTMLElement>) => (focused.current = { pane: p, el: e.target }),
    onBlur: (e: React.FocusEvent<HTMLElement>) => (e.relatedTarget || e.target.checkVisibility()) && (focused.current = null),
  });
  useLayoutEffect(() => {
    if (!wide && focused.current) show(focused.current.pane);
  }, [wide]);
  // Else focus moves to the pane switch (narrow) or the page.
  useEffect(() => {
    requestAnimationFrame(() => {
      if (!lost()) return;
      const el = focused.current?.el;
      if (el?.isConnected && el.checkVisibility()) el.focus();
      else if (wide) focusMain();
      else document.querySelector<HTMLElement>('[aria-label="Show"] [aria-checked="true"]')?.focus();
    });
  }, [wide]);

  // A pill opens its tab, wherever Tools is.
  const openTab = (tab: ToolsTab) => {
    setTab(demo.id, tab);
    if (wide) toggle("inspector", true);
    else {
      show("tools");
      // The Chat pane (and the pill in it) goes away: focus follows to the tab.
      requestAnimationFrame(() => document.getElementById(`tools-tab-${tab}`)?.focus());
    }
  };
  // Chat and Tools are fixed-width columns that slide shut; below `wide` each is a full-width pane.
  const column = "flex min-h-0 shrink-0 max-wide:w-full wide:overflow-hidden transition-[width] duration-(--rx-dur-slow) ease-rx motion-reduce:transition-none";

  return (
    <div className="relative flex h-dvh min-h-(--rx-window-min-h) min-w-(--rx-window-min-w) flex-col overflow-clip">
      {/* The page heading for screen readers, whichever pane is shown; the toolbar shows these names. */}
      <h1 className="sr-only">
        {demo.name} · {project.name}
      </h1>
      <WorkspaceBar
        project={project}
        demo={demo}
        chatOpen={wide ? chatOpen : pane === "chat"}
        onToggleChat={keepFocus("toggle-chat", () => (wide ? toggle("chat") : flip("chat")))}
        toolsOpen={wide ? toolsOpen : pane === "tools"}
        onToggleTools={keepFocus("toggle-tools", () => (wide ? toggle("inspector") : flip("tools")))}
      />
      <div className="shrink-0 border-b border-border bg-surface px-lg py-sm wide:hidden">
        <Segmented label="Show" stretch value={pane} options={PANES} onChange={show} />
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div {...track("chat")} inert={wide && !chatOpen} className={cn(column, chatOpen ? "wide:w-(--rx-chat-w)" : "wide:w-0", pane !== "chat" && "max-wide:hidden")}>
          <ChatBar demo={demo} onPill={openTab} />
        </div>
        <section {...track("preview")} aria-label="Preview" className={cn("dot-grid flex min-h-0 min-w-0 flex-1", pane !== "preview" && "max-wide:hidden")}>
          <Preview demo={demo} />
        </section>
        <div {...track("tools")} inert={wide && !toolsOpen} className={cn(column, toolsOpen ? "wide:w-(--rx-tools-w)" : "wide:w-0", pane !== "tools" && "max-wide:hidden")}>
          <ToolsPanel demo={demo} />
        </div>
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  return <WithDemo>{(project, demo) => <DemoWorkspace key={demo.id} project={project} demo={demo} />}</WithDemo>;
}
