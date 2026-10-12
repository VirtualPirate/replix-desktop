import { useEffect, useState, type CSSProperties } from "react";
import type { Demo, Project, ToolsTab } from "@shared/types";
import { useLayout } from "@/lib/layout";
import { useStore } from "@/lib/store";
import { WIDE, useMedia } from "@/lib/use-media";
import { useDocumentTitle } from "@/lib/use-document-title";
import { WithDemo } from "@/components/app/page-state";
import { WorkspaceBar } from "@/components/workspace/workspace-bar";
import { ChatBar, useChatWidth } from "@/components/workspace/chat-bar";
import { Preview } from "@/components/workspace/preview";
import { ToolsPanel } from "@/components/workspace/tools-panel";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/components/ui/cn";

// One demo's workspace: chat | preview | tools. Chat is the workspace's
// sidebar and Tools its inspector; both can be hidden (View menu, toolbar).
// Below the `wide` breakpoint (1000px) it shows one pane at a time.

type Pane = "chat" | "preview" | "tools";
const PANES: { value: Pane; label: string }[] = [
  { value: "chat", label: "Chat" },
  { value: "preview", label: "Preview" },
  { value: "tools", label: "Tools" },
];

function DemoWorkspace({ project, demo }: { project: Project; demo: Demo }) {
  const [pane, setPane] = useState<Pane>("preview");
  const [chatWidth, setChatWidth] = useChatWidth();
  const chatOpen = useLayout((s) => s.chat);
  const toolsOpen = useLayout((s) => s.inspector);
  const toggle = useLayout((s) => s.toggle);
  const setTab = useStore((s) => s.setTab);
  const wide = useMedia(WIDE);
  // Animate width only while showing/hiding, not while the chat is dragged wider.
  const [sliding, setSliding] = useState(false);
  useEffect(() => {
    let t = 0;
    const unsub = useLayout.subscribe((now, prev) => {
      if (now.chat === prev.chat && now.inspector === prev.inspector) return;
      setSliding(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setSliding(false), 400);
    });
    return () => (unsub(), window.clearTimeout(t));
  }, []);
  useDocumentTitle(`${demo.name} · ${project.name}`);

  const flip = (p: Pane) => setPane(pane === p ? "preview" : p);
  // A pill opens its tab, wherever Tools is.
  const openTab = (tab: ToolsTab) => {
    setTab(demo.id, tab);
    if (wide) toggle("inspector", true);
    else setPane("tools");
  };
  const slide = sliding ? "transition-[width] duration-(--rx-dur-slow) ease-rx motion-reduce:transition-none" : "";

  return (
    <div className="relative flex h-dvh min-h-(--rx-window-min-h) min-w-(--rx-window-min-w) flex-col overflow-hidden">
      <WorkspaceBar
        project={project}
        demo={demo}
        chatOpen={wide ? chatOpen : pane === "chat"}
        onToggleChat={() => (wide ? toggle("chat") : flip("chat"))}
        toolsOpen={wide ? toolsOpen : pane === "tools"}
        onToggleTools={() => (wide ? toggle("inspector") : flip("tools"))}
      />
      <div className="shrink-0 border-b border-border bg-surface px-lg py-sm wide:hidden">
        <Segmented label="Show" stretch value={pane} options={PANES} onChange={setPane} />
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div
          data-sidebar=""
          inert={(wide && !chatOpen) || undefined}
          className={cn(
            "relative flex min-h-0 shrink-0 max-wide:w-full",
            // Clip only while hidden or sliding: the resize handle hangs over the edge.
            (!chatOpen || sliding) && "wide:overflow-hidden",
            chatOpen ? "wide:w-[min(var(--chat-w),var(--rx-chat-compact-w))] xl:w-(--chat-w)" : "wide:w-0",
            slide,
            pane !== "chat" && "max-wide:hidden",
          )}
          style={{ "--chat-w": `${chatWidth}px` } as CSSProperties}
        >
          <ChatBar demo={demo} width={chatWidth} onResize={setChatWidth} onPill={openTab} />
        </div>
        <section aria-label="Preview" className={cn("dot-grid flex min-h-0 min-w-0 flex-1", pane !== "preview" && "max-wide:hidden")}>
          <Preview demo={demo} />
        </section>
        <div
          data-inspector=""
          inert={(wide && !toolsOpen) || undefined}
          className={cn("flex min-h-0 shrink-0 max-wide:w-full wide:overflow-hidden", toolsOpen ? "wide:w-(--rx-tools-w)" : "wide:w-0", slide, pane !== "tools" && "max-wide:hidden")}
        >
          <ToolsPanel demo={demo} />
        </div>
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  return <WithDemo>{(project, demo) => <DemoWorkspace key={demo.id} project={project} demo={demo} />}</WithDemo>;
}
