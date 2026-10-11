import { useEffect, useState, type CSSProperties } from "react";
import { useLayout } from "@/lib/layout";
import { DESKTOP, useMedia } from "@/lib/use-media";
import { useStore, versionLabel, type Workspace } from "@/lib/store";
import { totalDuration } from "@/lib/storyboard";
import { CREATE_MS, UNDERSTAND_MS } from "@/lib/timelines";
import { usePlayback } from "@/lib/playback";
import { useDocumentTitle } from "@/lib/use-document-title";
import { useToast } from "@/lib/toast";
import { WithDemo } from "@/components/app/page-state";
import { WorkspaceBar } from "@/components/workspace/workspace-bar";
import { BriefCanvas, StoryboardCanvas, UnderstandCanvas } from "@/components/workspace/canvas";
import { ChatBar, useChatWidth } from "@/components/workspace/chat-bar";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/components/ui/cn";
import { ToolsPanel, readLogo } from "@/components/workspace/tools-panel";
import { ReadyCanvas } from "@/components/workspace/ready-canvas";
import { ReadyModals } from "@/components/workspace/ready-modals";

// One demo's workspace. `project.phase` (the demo's phase) decides what the
// canvas shows; the chat bar is always there on the left. `project` is the
// demo merged with its project's product understanding.

const BRIEF_DELAY = 1500;
const REPLY_DELAY = 700;
/** Mock: how long after "Watch for changes" is turned on the code "changes". */
const WATCH_CHANGE_MS = 8000;

/** Below lg the workspace shows one pane at a time. */
type Pane = "chat" | "canvas" | "tools";

function DemoWorkspace({ project }: { project: Workspace }) {
  const s = useStore.getState();
  const id = project.id;
  const [thinking, setThinking] = useState(false);
  const [briefing, setBriefing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pane, setPane] = useState<Pane>("canvas");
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

  // --- Phase timers (all derived from stored timestamps, so they resume) ---
  useEffect(() => {
    if (project.phase !== "understanding") return;
    if (!project.analysis) {
      const left = Math.max(0, project.createdAt + UNDERSTAND_MS - Date.now());
      const t = window.setTimeout(() => s.completeAnalysis(id), left);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => s.askLogin(id), 1800);
    return () => window.clearTimeout(t);
  }, [project.phase, project.analysis, project.createdAt, id, s]);

  useEffect(() => {
    if (project.phase !== "creating" || !project.createStartedAt) return;
    const left = Math.max(0, project.createStartedAt + CREATE_MS - Date.now());
    const t = window.setTimeout(() => {
      const before = useStore.getState().demos.find((d) => d.id === id);
      s.finishCreating(id);
      const after = useStore.getState().demos.find((d) => d.id === id);
      const v = after?.versions.find((x) => x.number === after.version);
      if (!v) return;
      // Renders that go straight to the ready state (update, teaser) name the version in full.
      useToast.getState().show(before?.afterCreate ? `Saved as ${versionLabel(v)}` : `Saved as v${v.number}`);
    }, left);
    return () => window.clearTimeout(t);
  }, [project.phase, project.createStartedAt, id, s]);

  // Mock code change a few seconds after watching starts (resumes after a refresh).
  const watch = project.watch;
  useEffect(() => {
    if (!watch?.on || watch.changed || !watch.since) return;
    const t = window.setTimeout(() => s.codeChanged(id), Math.max(0, watch.since + WATCH_CHANGE_MS - Date.now()));
    return () => window.clearTimeout(t);
  }, [watch?.on, watch?.changed, watch?.since, id, s]);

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

  const submitBrief = (prompt: string) => {
    s.submitBrief(id, prompt);
    setBriefing(true);
    window.setTimeout(() => {
      s.buildStoryboard(id);
      setBriefing(false);
    }, BRIEF_DELAY);
  };

  const reply = (text: string) => {
    setThinking(true);
    window.setTimeout(() => {
      s.addMessage(id, "ai", text);
      setThinking(false);
    }, REPLY_DELAY);
  };

  const onSend = (text: string) => {
    const phase = useStore.getState().demos.find((d) => d.id === id)?.phase;
    if (phase === "brief") return submitBrief(text);
    if (phase === "login") {
      if (/once|myself|me\b/i.test(text)) return s.chooseLogin(id, "once");
      if (/test|account|credential/i.test(text)) return s.chooseLogin(id, "test", text.match(/\S+@\S+/)?.[0]);
    }
    s.addMessage(id, "user", text);
    if (phase === "storyboard" || phase === "done") {
      setThinking(true);
      window.setTimeout(() => {
        s.addMessage(id, "ai", useStore.getState().runCommand(id, text));
        setThinking(false);
      }, REPLY_DELAY);
      return;
    }
    if (phase === "creating") return reply("Noted. I'll apply that once this version is ready.");
    reply("Got it. I'll keep that in mind when I plan the video.");
  };

  const onAttach = (file: File) => {
    const name = file.name;
    if (file.type.startsWith("audio/")) {
      s.updateSettings(id, { music: "upload", musicFile: name });
      reply(`Added your music: ${name}`);
    } else if (/\.(srt|vtt)$/i.test(name)) {
      s.updateSettings(id, { subtitlesFile: name, captions: true });
      reply(`Added your captions: ${name}`);
    } else if (file.type.startsWith("image/")) {
      readLogo(file, (url) => s.updateSettings(id, { brand: "upload", logoFile: name, logoUrl: url }));
      reply(`Added your logo: ${name}`);
    } else {
      reply(`I can use audio, .srt or .vtt captions, or an image. ${name} isn't one of those.`);
    }
  };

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
        <ChatBar project={project} thinking={thinking || briefing} width={chatWidth} onResize={setChatWidth} onSend={onSend} onAttach={onAttach} onBriefPick={submitBrief} briefing={briefing} />
      </div>
      <section aria-label="Canvas" className={cn("@container", board || ready ? "dot-grid flex min-h-0 min-w-0 flex-1" : "dot-grid min-h-0 min-w-0 flex-1 overflow-y-auto", shown !== "canvas" && "max-lg:hidden")}>
        {project.phase === "understanding" || project.phase === "login" ? <UnderstandCanvas project={project} /> : null}
        {project.phase === "brief" ? <BriefCanvas project={project} onPick={submitBrief} waiting={briefing} /> : null}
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
              const i = project.scenes.findIndex((x) => x.id === project.selectedSceneId);
              pb.seek(totalDuration(project.scenes.slice(0, Math.max(0, i))) + 0.001);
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
