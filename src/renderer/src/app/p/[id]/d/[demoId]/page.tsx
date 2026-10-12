import { useEffect, useState, type CSSProperties } from "react";
import { useLayout } from "@/lib/layout";
import { DESKTOP, useMedia } from "@/lib/use-media";
import { useStore, type Workspace } from "@/lib/store";
import { totalDuration } from "@/lib/storyboard";
import { usePlayback } from "@/lib/playback";
import { useDocumentTitle } from "@/lib/use-document-title";
import { useDemoJob } from "@/lib/jobs";
import { startAnalysis, submitBrief } from "@/lib/orchestrator";
import { WithDemo } from "@/components/app/page-state";
import { WorkspaceBar } from "@/components/workspace/workspace-bar";
import { BriefCanvas, StoryboardCanvas, UnderstandCanvas } from "@/components/workspace/canvas";
import { ChatBar, useChatWidth } from "@/components/workspace/chat-bar";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/components/ui/cn";
import { ToolsPanel } from "@/components/workspace/tools-panel";
import { ReadyCanvas } from "@/components/workspace/ready-canvas";
import { ReadyModals } from "@/components/workspace/ready-modals";
import { useLoginForm } from "@/components/workspace/login-choice";

// One demo's workspace. `project.phase` (the demo's phase) decides what the
// canvas shows; the chat bar is always there on the left. `project` is the
// demo merged with its project's product understanding.

/** Below lg the workspace shows one pane at a time. */
type Pane = "chat" | "canvas" | "tools";

function DemoWorkspace({ project }: { project: Workspace }) {
  const id = project.id;
  const briefing = !!useDemoJob(id, "plan");
  const [picking, setPicking] = useState(false);
  const [pane, setPane] = useState<Pane>("canvas");
  // The test-account form is on the canvas: show it when the chat's quick reply opens it.
  const loginForm = useLoginForm((s) => s.open);
  useEffect(() => {
    if (loginForm) setPane("canvas");
  }, [loginForm]);
  const [chatWidth, setChatWidth] = useChatWidth();
  // Chat is the workspace's sidebar and Tools its inspector; both can be hidden (View menu, toolbar).
  const chatOpen = useLayout((s) => s.chat);
  const inspectorOpen = useLayout((s) => s.inspector);
  const toggle = useLayout((s) => s.toggle);
  const desktop = useMedia(DESKTOP);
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
  useDocumentTitle(`${project.demoName} · ${project.name}`);

  // Opening a version that was already downloaded shows its ready state.
  useEffect(() => {
    const st = useStore.getState();
    const d = st.demos.find((x) => x.id === id);
    if (d?.phase === "done" && d.versions.find((v) => v.number === d.version)?.downloadedAt) st.showReady(id, true);
  }, [id]);

  // Reading the code starts when the workspace opens (unless it's running, done, or waiting for "Try again").
  const understanding = project.phase === "understanding" && !project.analysis;
  useEffect(() => {
    if (understanding) startAnalysis(id);
  }, [understanding, id]);

  // --- Playback follows the storyboard ---
  const total = totalDuration(project.scenes);
  useEffect(() => {
    usePlayback.getState().setTotal(total);
  }, [total]);
  useEffect(() => {
    const pb = usePlayback.getState();
    if (project.phase === "storyboard" || project.phase === "done") {
      if (project.phase === "done") pb.seek(0);
      pb.play();
    }
    return () => usePlayback.getState().pause();
  }, [project.phase]);

  const ready = project.phase === "done" && !!project.ready;
  const board = !ready && (project.phase === "storyboard" || project.phase === "creating" || project.phase === "done");
  const tools = !ready && (project.phase === "storyboard" || project.phase === "done");
  const shown: Pane = pane === "tools" && !tools ? "canvas" : pane;
  const panes: { value: Pane; label: string }[] = [
    { value: "chat", label: "Chat" },
    { value: "canvas", label: "Canvas" },
    ...(tools ? [{ value: "tools" as const, label: "Tools" }] : []),
  ];

  const slide = sliding ? "transition-[width] duration-(--rx-dur-slow) ease-rx motion-reduce:transition-none" : "";

  return (
    <div className="relative flex h-dvh min-h-(--rx-window-min-h) min-w-(--rx-window-min-w) flex-col overflow-hidden">
      <WorkspaceBar
        project={project}
        chatOpen={desktop ? chatOpen : shown === "chat"}
        onToggleChat={() => (desktop ? toggle("chat") : setPane(shown === "chat" ? "canvas" : "chat"))}
        tools={tools}
        toolsOpen={inspectorOpen}
        onToggleTools={() => (desktop ? toggle("inspector") : setPane(shown === "tools" ? "canvas" : "tools"))}
      />
      <ReadyModals project={project} />
      <div className="shrink-0 border-b border-border bg-surface px-lg py-sm lg:hidden">
        <Segmented label="Show" size="regular" stretch value={shown} options={panes} onChange={setPane} />
      </div>
      <div className="relative flex min-h-0 flex-1">
      <div
        data-sidebar=""
        inert={(!chatOpen && desktop) || undefined}
        className={cn(
          "relative flex min-h-0 shrink-0 max-lg:w-full",
          // Clip only while hidden or sliding: the resize handle hangs over the edge.
          (!chatOpen || sliding) && "lg:overflow-hidden",
          chatOpen ? "lg:w-[min(var(--chat-w),var(--rx-chat-compact-w))] xl:w-(--chat-w)" : "lg:w-0",
          slide,
          shown !== "chat" && "max-lg:hidden",
        )}
        style={{ "--chat-w": `${chatWidth}px` } as CSSProperties}
      >
        <ChatBar project={project} width={chatWidth} onResize={setChatWidth} />
      </div>
      <section aria-label="Canvas" className={cn("@container", board || ready ? "dot-grid flex min-h-0 min-w-0 flex-1" : "dot-grid min-h-0 min-w-0 flex-1 overflow-y-auto", shown !== "canvas" && "max-lg:hidden")}>
        {project.phase === "understanding" || project.phase === "login" ? <UnderstandCanvas project={project} /> : null}
        {project.phase === "brief" ? <BriefCanvas project={project} onPick={(prompt) => submitBrief(id, prompt)} waiting={briefing} /> : null}
        {board ? <StoryboardCanvas project={project} picking={picking} onPicked={() => setPicking(false)} /> : null}
        {ready ? <ReadyCanvas project={project} /> : null}
      </section>
      {tools ? (
        <div
          data-inspector=""
          inert={(!inspectorOpen && desktop) || undefined}
          className={cn("flex min-h-0 shrink-0 max-lg:w-full lg:overflow-hidden", inspectorOpen ? "lg:w-(--rx-tools-w)" : "lg:w-0", slide, shown !== "tools" && "max-lg:hidden")}
        >
        <ToolsPanel
          project={project}
          picking={picking}
          onPick={() => {
            const next = !picking;
            setPicking(next);
            if (next) {
              // Picking happens on the preview, so show it on small screens.
              setPane("canvas");
              const pb = usePlayback.getState();
              pb.pause();
              // From the store, not this render: a Scene tab still animating out calls a stale copy of this handler.
              const d = useStore.getState().demos.find((x) => x.id === id);
              const scenes = d?.scenes ?? project.scenes;
              const i = scenes.findIndex((x) => x.id === d?.selectedSceneId);
              // Past the 0.4s transition in, so the scene (with its new target) still shows once picking ends.
              pb.seek(totalDuration(scenes.slice(0, Math.max(0, i))) + 0.45);
            }
          }}
        />
        </div>
      ) : null}
      </div>
    </div>
  );
}

export default function WorkspacePage() {
  return <WithDemo>{(workspace) => <DemoWorkspace key={workspace.id} project={workspace} />}</WithDemo>;
}
