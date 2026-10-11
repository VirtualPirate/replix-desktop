import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, Plus } from "@phosphor-icons/react/ssr";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { fileCountFor, useStore, videoFileName, voiceNames, type Workspace } from "@/lib/store";
import type { ChatMessage } from "@shared/types";
import { RESOLUTION } from "@/lib/exports";
import { promptSuggestions } from "@/lib/taskly";
import { formatTime, totalDuration } from "@/lib/storyboard";
import { creatingState, understandingState, type LogLine } from "@/lib/timelines";
import { useNow } from "@/lib/use-now";
import { TasklyThumb } from "@/components/taskly/screens";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/components/ui/cn";
import { DownloadButton, ShareLinkButton } from "./video-actions";
import { useReadyUi } from "./ready-ui";

// The assistant panel, modelled on Claude's chat: plain assistant text,
// soft user bubbles, quick replies docked above a calm composer. Width is
// user-adjustable. Navigation lives in the workspace bar above.

export const CHAT_MIN = 320;
export const CHAT_MAX = 520;
/** Mirrors --rx-chat-w in tokens.css. */
export const CHAT_DEFAULT = 380;
// New key so widths saved before 380px became the default don't stick.
const WIDTH_KEY = "rx-chat-width";

function readWidth() {
  try {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    return saved >= CHAT_MIN && saved <= CHAT_MAX ? saved : CHAT_DEFAULT;
  } catch {
    return CHAT_DEFAULT;
  }
}

export function useChatWidth() {
  const [w, setW] = useState(() => (typeof window === "undefined" ? CHAT_DEFAULT : readWidth()));
  const set = (next: number) => {
    const v = Math.round(Math.min(CHAT_MAX, Math.max(CHAT_MIN, next)));
    setW(v);
    try {
      localStorage.setItem(WIDTH_KEY, String(v));
    } catch {}
  };
  return [w, set] as const;
}

function Log({ lines }: { lines: LogLine[] }) {
  return (
    <ul className="mt-sm flex flex-col gap-sm rounded-md border border-border bg-surface px-md py-md text-subheadline">
      {lines.map((l) => (
        <li
          key={l.label}
          className={cn(
            "flex items-center gap-sm transition-colors duration-(--rx-dur)",
            l.state === "waiting" ? "text-subtle" : l.state === "active" ? "font-medium text-text" : "text-muted",
          )}
        >
          {/* Steps: done = filled with a check, current = outlined and pulsing, upcoming = faint. */}
          {l.state === "done" ? (
            <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center rounded-pill bg-surface-sunken text-text">
              <Check weight="bold" className="size-2.5" />
            </span>
          ) : l.state === "active" ? (
            <span aria-hidden="true" className="live-pulse size-4 shrink-0 rounded-pill border border-text" />
          ) : (
            <span aria-hidden="true" className="size-4 shrink-0 rounded-pill border border-border" />
          )}
          <span className="min-w-0 truncate">{l.label}</span>
        </li>
      ))}
    </ul>
  );
}

type BriefProps = { onBriefPick: (prompt: string) => void; briefing: boolean };
type Reply = { label: string; onPick: () => void; disabled?: boolean };

// Suggestions once there's a storyboard. Each one is a chat command.
const SUGGESTIONS = ["Make it shorter", "Add a closing scene", "Fade transitions", "Bigger captions"];

/**
 * The capsules above the composer. A pending question's options win;
 * otherwise, suggestions for the phase. Asking anything else clears them.
 */
function quickReplies(project: Workspace, thinking: boolean, brief: BriefProps, send: (text: string) => void): Reply[] {
  const last = [...project.chat].reverse().find((m) => m.role !== "event");
  const asking = last?.role === "ai" ? last.card : undefined;
  const s = useStore.getState();
  if (project.phase === "login" && asking === "login") {
    return [
      { label: "I’ll sign in once", onPick: () => s.chooseLogin(project.id, "once") },
      { label: "Use a test account", onPick: () => s.chooseLogin(project.id, "test", "demo@taskly.app") },
    ];
  }
  if (project.phase === "brief" && asking === "brief") {
    return promptSuggestions.map((p) => ({
      label: `${p.label} · ${p.seconds}s`,
      disabled: brief.briefing,
      onPick: () => {
        s.setBrief(project.id, { seconds: p.seconds, purpose: p.purpose });
        brief.onBriefPick(`${p.label} · ${p.seconds}s`);
      },
    }));
  }
  if ((project.phase === "storyboard" || project.phase === "done") && !thinking) {
    const said = new Set(project.chat.filter((m) => m.role === "user").map((m) => m.text));
    return SUGGESTIONS.filter((t) => !said.has(t)).map((t) => ({ label: t, onPick: () => send(t) }));
  }
  return [];
}

function QuickReplies({ replies }: { replies: Reply[] }) {
  // One set at a time: the old chips leave before the new ones come in.
  return (
    <AnimatePresence initial={false} mode="wait">
      {replies.length ? (
        <motion.div
          key={replies.map((r) => r.label).join()}
          role="group"
          aria-label="Quick replies"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="mb-sm flex flex-wrap gap-sm"
        >
          {replies.map((r) => (
            <button
              key={r.label}
              type="button"
              disabled={r.disabled}
              onClick={r.onPick}
              className="h-(--rx-control-md) pointer-coarse:min-h-(--rx-touch-target) rounded-pill border border-border-strong px-md text-footnote font-medium text-text transition-[border-color,background-color] duration-(--rx-dur) hover:bg-surface-muted disabled:opacity-50"
            >
              {r.label}
            </button>
          ))}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function Card({ project, card, m }: { project: Workspace; card: NonNullable<ChatMessage["card"]>; m: ChatMessage }) {
  const live = (card === "activity" && project.phase === "understanding") || (card === "creating" && project.phase === "creating");
  const now = useNow(live, 150);
  if (card === "activity") {
    const elapsed = project.analysis ? Infinity : now - project.createdAt;
    return (
      <>
        <p className="text-subheadline font-semibold text-text">Reading your code…</p>
        <Log lines={understandingState(elapsed, fileCountFor(project)).log} />
      </>
    );
  }
  // Questions: their options show as quick replies above the composer.
  if (card === "login" || card === "brief") return null;
  if (card === "storyboard") {
    return (
      <p className="tabular mt-sm inline-flex rounded-pill border border-border px-md py-inset font-mono text-caption text-muted">
        {project.scenes.length} scenes · {formatTime(totalDuration(project.scenes))} · {project.brief.format}
      </p>
    );
  }
  if (card === "creating") {
    const elapsed = project.phase === "creating" && project.createStartedAt ? now - project.createStartedAt : Infinity;
    return <Log lines={creatingState(elapsed, project.scenes, voiceNames[project.settings.voice]).log} />;
  }
  if (card === "ready") {
    // The version this message announced.
    const v = project.versions.find((x) => `ready-${x.number}` === m.key);
    const scenes = v?.scenes ?? project.scenes;
    const open = useReadyUi.getState().show;
    return (
      <div className="mt-sm flex flex-col gap-sm rounded-md border border-border bg-surface-muted p-md">
        <div className="flex items-center gap-md">
          <TasklyThumb kind={scenes[0]?.screen ?? "dashboard"} updated={scenes[0]?.updated} className="w-16 shrink-0" />
          <div className="min-w-0">
            <p className="text-subheadline font-medium text-text">Your demo is ready.</p>
            <p className="tabular font-mono text-caption text-muted">
              {formatTime(totalDuration(scenes))} · {project.brief.format} · {RESOLUTION}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-xs">
          <Chip size="regular" onClick={() => open("share")}>
            Share a link
          </Chip>
          <Chip size="regular" onClick={() => open("sizes")}>
            Other sizes
          </Chip>
        </div>
      </div>
    );
  }
  if (card === "update") {
    return (
      <Button size="regular" variant="secondary" className="mt-sm" onClick={() => useReadyUi.getState().show("review")}>
        Review update
      </Button>
    );
  }
  return (
    <div className="mt-sm overflow-hidden rounded-md border border-border bg-surface-muted">
      <TasklyThumb kind={project.scenes[0]?.screen ?? "dashboard"} className="rounded-none border-0" />
      <div className="flex flex-col gap-sm p-md">
        <p className="text-subheadline font-semibold">
          {project.demoName} · <span className="tabular font-mono">{formatTime(totalDuration(project.scenes))}</span>
        </p>
        <div className="flex flex-wrap gap-sm">
          {/* In the ready state the Orchid action is "Share a link", so this one steps back. */}
          <DownloadButton size="regular" variant={project.ready ? "secondary" : "cta"} fileName={videoFileName(project.name, project.demoName, project.version)} demoId={project.id} version={project.version} />
          <ShareLinkButton size="regular" />
        </div>
      </div>
    </div>
  );
}

function Message({ project, m }: { project: Workspace; m: ChatMessage }) {
  if (m.role === "event") {
    return <p className="flex items-center gap-sm text-footnote text-subtle before:h-px before:w-3 before:shrink-0 before:bg-border-strong">{m.text}</p>;
  }
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[88%] whitespace-pre-wrap rounded-lg bg-surface-muted px-lg py-sm text-subheadline leading-relaxed text-text">
          <span className="sr-only">You: </span>
          {m.text}
        </p>
      </div>
    );
  }
  // Hierarchy: questions are semibold, status titles are small and semibold, replies are regular.
  const question = m.card === "login" || m.card === "brief";
  const status = m.card === "creating";
  return (
    <div className="text-body leading-relaxed text-text">
      <span className="sr-only">Replix: </span>
      {m.card ? (
        <>
          {m.card !== "activity" && m.text ? <p className={cn(question && "font-semibold", status && "text-subheadline font-semibold")}>{m.text}</p> : null}
          <Card project={project} card={m.card} m={m} />
        </>
      ) : (
        <p className="whitespace-pre-wrap">{m.text}</p>
      )}
    </div>
  );
}

export function ChatBar({
  project,
  thinking,
  width,
  onResize,
  onSend,
  onAttach,
  onBriefPick,
  briefing,
  className,
}: {
  project: Workspace;
  className?: string;
  thinking: boolean;
  width: number;
  onResize: (w: number) => void;
  onSend: (text: string) => void;
  onAttach: (file: File) => void;
} & BriefProps) {
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Messages that existed on mount don't animate in.
  const [initial] = useState(() => new Set(project.chat.map((m) => m.id)));

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [project.chat.length, thinking, project.phase]);

  // Grow with the text up to 8 lines, then scroll inside.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const max = parseFloat(cs.lineHeight) * 8 + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [text]);

  const send = () => {
    const v = text.trim();
    if (!v || thinking) return;
    onSend(v);
    setText("");
  };
  const replies = quickReplies(project, thinking, { onBriefPick, briefing }, onSend);
  const empty = !text.trim();
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const startDrag = (e: RPointerEvent<HTMLDivElement>) => {
    const startX = e.clientX;
    const startW = width;
    const move = (ev: PointerEvent) => onResize(startW + ev.clientX - startX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    // Below lg the chat is one of the workspace's panes (full width); from lg it's the resizable left column,
    // capped at --rx-chat-compact-w until xl so the canvas keeps room.
    <aside
      aria-label="Chat with Replix"
      className={cn(
        "relative flex min-h-0 w-full shrink-0 flex-col bg-surface lg:w-[min(var(--chat-w),var(--rx-chat-compact-w))] lg:border-r lg:border-border xl:w-(--chat-w)",
        className,
      )}
      style={{ "--chat-w": `${width}px` } as CSSProperties}
    >

      <div ref={list} className="relative min-h-0 flex-1 overflow-y-auto px-xl py-xl" aria-live="polite">
        <div className="flex flex-col gap-xl">
          <AnimatePresence initial={false}>
            {project.chat.map((m) => (
              <motion.div
                key={m.id}
                initial={initial.has(m.id) ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <Message project={project} m={m} />
              </motion.div>
            ))}
          </AnimatePresence>
          {thinking ? (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="live-pulse text-body font-medium">
              Thinking…
            </motion.p>
          ) : null}
        </div>
      </div>

      <div className="shrink-0 px-md pb-md">
        <QuickReplies replies={replies} />
        <div className="rounded-(--rx-composer-radius) border border-border bg-surface-muted transition-[border-color] duration-(--rx-dur) focus-within:border-selected-border">
          <label htmlFor="composer" className="sr-only">
            Message Replix
          </label>
          <textarea
            ref={box}
            id="composer"
            name="message"
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder="Reply to Replix…"
            className="composer-input block w-full resize-none bg-transparent px-lg pb-2xs pt-lg text-body text-text wrap-anywhere [word-break:break-word] placeholder:text-subtle focus:outline-none"
          />
          <div className="flex items-center justify-between px-sm pb-sm pt-xs">
            <input
              ref={file}
              type="file"
              accept="audio/*,.srt,.vtt,image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onAttach(f);
                e.target.value = "";
              }}
            />
            <IconButton label="Attach music, captions or a logo" size="regular" onClick={() => file.current?.click()}>
              <Plus aria-hidden="true" weight="bold" className="size-4" />
            </IconButton>
            <button
              type="button"
              aria-label="Send"
              onClick={send}
              disabled={empty || thinking}
              className={cn(
                "grid size-(--rx-control-md) pointer-coarse:size-(--rx-touch-target) place-items-center rounded-pill transition-[background-color,color,opacity] duration-(--rx-dur)",
                empty || thinking ? "bg-surface-sunken text-subtle" : "bg-text text-bg hover:opacity-90",
              )}
            >
              <ArrowUp aria-hidden="true" weight="bold" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Drag to resize; double-click resets. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize chat"
        aria-valuemin={CHAT_MIN}
        aria-valuemax={CHAT_MAX}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startDrag}
        onDoubleClick={() => onResize(CHAT_DEFAULT)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") onResize(width - 16);
          if (e.key === "ArrowRight") onResize(width + 16);
        }}
        className="group absolute inset-y-0 -right-xs z-30 w-3 cursor-col-resize max-lg:hidden"
      >
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors duration-(--rx-dur) group-hover:bg-border-strong group-focus-visible:bg-selected-border" />
      </div>
    </aside>
  );
}
