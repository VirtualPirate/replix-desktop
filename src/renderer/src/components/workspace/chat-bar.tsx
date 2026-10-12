import {
  AssistantRuntimeProvider,
  AttachmentPrimitive,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  generateId,
  useAuiState,
  useExternalStoreRuntime,
  type AppendMessage,
  type AttachmentAdapter,
  type MessageState,
  type ThreadMessageLike,
} from "@assistant-ui/react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Check, Plus, X } from "@phosphor-icons/react/ssr";
import { useMemo, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { useStore, voiceNames, type Workspace } from "@/lib/store";
import type { ChatCard, ChatMessage, JobKind, LogLine, Scene, VideoSettings } from "@shared/types";
import { RESOLUTION } from "@/lib/exports";
import { formatTime, totalDuration } from "@/lib/storyboard";
import { useAnalysisJob, useDemoJob } from "@/lib/jobs";
import * as orchestrator from "@/lib/orchestrator";
import { ViewThumb } from "@/components/views/view-thumb";
import { Button, IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/components/ui/cn";
import { DownloadButton, ShareLinkButton } from "./video-actions";
import { useReadyUi } from "./ready-ui";
import { useLoginForm } from "./login-choice";

// The assistant panel, modelled on Claude's chat: plain assistant text,
// soft user bubbles, quick replies docked above a calm composer. Width is
// user-adjustable. Built on assistant-ui: the demo's chat (store) is the
// thread through an external-store runtime; cards ride on message metadata.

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

/** A finished "Creating your video" log (the live one comes from the film job). */
function creatingDone(product: string, scenes: Pick<Scene, "title">[], s: VideoSettings): LogLine[] {
  const labels = [
    `Opening ${product}`,
    ...scenes.map((sc, i) => `Filming scene ${i + 1} of ${scenes.length} · ${sc.title}`),
    ...(s.voice !== "none" ? [`Adding narration (${voiceNames[s.voice]})`] : []),
    ...(s.music !== "none" ? ["Adding music"] : []),
    ...(s.captions ? ["Adding captions"] : []),
    "Final touches",
  ];
  return labels.map((label) => ({ label, state: "done" }));
}

type Reply = { label: string; onPick: () => void; disabled?: boolean };

// Suggestions once there's a storyboard. Each one goes to Claude as a chat message.
const SUGGESTIONS = ["Make it shorter", "Add a closing scene", "Fade transitions", "Bigger captions"];

/** Opens the test-account form (on the canvas) and puts the cursor in its email field. */
function openTestAccount() {
  useLoginForm.getState().set(true);
  // Two frames: on narrow windows the canvas pane is shown first.
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[aria-label="Test account email"]')?.focus()));
}

/**
 * The capsules above the composer. A pending question's options win;
 * otherwise, suggestions for the phase. Asking anything else clears them.
 */
function quickReplies(project: Workspace, running: boolean): Reply[] {
  const last = [...project.chat].reverse().find((m) => m.role !== "event");
  const asking = last?.role === "ai" ? last.card : undefined;
  const s = useStore.getState();
  if (project.phase === "login" && asking === "login") {
    return [
      { label: "I’ll sign in once", onPick: () => s.chooseLogin(project.id, "once") },
      { label: "Use a test account", onPick: openTestAccount },
    ];
  }
  if (project.phase === "brief" && asking === "brief") {
    return (project.analysis?.suggestions ?? []).map((p) => ({
      label: `${p.label} · ${p.seconds}s`,
      disabled: running,
      onPick: () => {
        s.setBrief(project.id, { seconds: p.seconds, purpose: p.purpose });
        orchestrator.submitBrief(project.id, `${p.label} · ${p.seconds}s`);
      },
    }));
  }
  if ((project.phase === "storyboard" || project.phase === "done") && !running) {
    const said = new Set(project.chat.filter((m) => m.role === "user").map((m) => m.text));
    return SUGGESTIONS.filter((t) => !said.has(t)).map((t) => ({ label: t, onPick: () => orchestrator.sendChat(project.id, t) }));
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

/** What a chat card needs, carried on the assistant-ui message's metadata. */
type CardMeta = { card?: ChatCard; key?: string; retry?: JobKind; last?: boolean; failed?: boolean };

function Card({ project, meta }: { project: Workspace; meta: CardMeta & { card: ChatCard } }) {
  const analysis = useAnalysisJob(project.projectId);
  const analysisLog = useStore((s) => s.projects.find((p) => p.id === project.projectId)?.analysisLog);
  const job = useDemoJob(project.id);
  const { card } = meta;
  if (card === "activity") {
    const live = meta.last ? analysis : undefined;
    const lines: LogLine[] = live?.log.length ? live.log : live ? [{ label: "Connecting to Claude Code", state: "active" }] : meta.failed ? [] : (analysisLog ?? []);
    return (
      <>
        <p className="text-subheadline font-semibold text-text">Reading your code…</p>
        {lines.length ? <Log lines={lines} /> : null}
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
    const live = meta.last && project.phase === "creating" && job && (job.kind === "film" || job.kind === "render") ? job : null;
    if (meta.last && project.phase === "creating" && !live) return <Log lines={[{ label: "Starting Claude Code", state: "active" }]} />;
    if (meta.failed) return null;
    return <Log lines={live?.log.length ? live.log : creatingDone(project.name, project.scenes, project.settings)} />;
  }
  if (card === "error") {
    // Only the latest error can be retried; it goes away when "Try again" starts the job again.
    return meta.last && meta.retry && !job ? (
      <Button size="regular" variant="secondary" className="mt-sm" onClick={() => orchestrator.retry(project.id, meta.retry!, meta.key)}>
        Try again
      </Button>
    ) : null;
  }
  if (card === "ready") {
    // The version this message announced.
    const v = project.versions.find((x) => `ready-${x.number}` === meta.key);
    const scenes = v?.scenes ?? project.scenes;
    const open = useReadyUi.getState().show;
    return (
      <div className="mt-sm flex flex-col gap-sm rounded-md border border-border bg-surface-muted p-md">
        <div className="flex items-center gap-md">
          <ViewThumb src={v?.thumb} className="w-16 shrink-0" />
          <div className="min-w-0">
            <p className="text-subheadline font-medium text-text">Your demo is ready.</p>
            <p className="tabular font-mono text-caption text-muted">
              {formatTime(v?.duration ?? totalDuration(scenes))} · {v?.format ?? project.brief.format} · {RESOLUTION}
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
  // "video": the first version, ready to download.
  const v = project.versions.find((x) => x.number === project.version);
  return (
    <div className="mt-sm overflow-hidden rounded-md border border-border bg-surface-muted">
      <ViewThumb src={v?.thumb} className="rounded-none border-0" />
      <div className="flex flex-col gap-sm p-md">
        <p className="text-subheadline font-semibold">
          {project.demoName} · <span className="tabular font-mono">{formatTime(v?.duration ?? totalDuration(project.scenes))}</span>
        </p>
        <div className="flex flex-wrap gap-sm">
          {/* In the ready state the Orchid action is "Share a link", so this one steps back. */}
          <DownloadButton size="regular" variant={project.ready ? "secondary" : "cta"} demoId={project.id} version={project.version} />
          <ShareLinkButton size="regular" />
        </div>
      </div>
    </div>
  );
}

const Text = ({ text, className }: { text: string; className?: string }) => <p className={cn("whitespace-pre-wrap", className)}>{text}</p>;

function Message({ project, message, animate }: { project: Workspace; message: MessageState; animate: boolean }) {
  const meta = (message.metadata.custom ?? {}) as CardMeta;
  const text = message.content.map((p) => (p.type === "text" ? p.text : "")).join("");
  let body;
  if (message.role === "system") {
    body = <p className="flex items-center gap-sm text-footnote text-subtle before:h-px before:w-3 before:shrink-0 before:bg-border-strong">{text}</p>;
  } else if (message.role === "user") {
    body = (
      <div className="flex justify-end">
        <p className="max-w-[88%] whitespace-pre-wrap rounded-lg bg-surface-muted px-lg py-sm text-subheadline leading-relaxed text-text">
          <span className="sr-only">You: </span>
          {text}
        </p>
      </div>
    );
  } else if ((message.metadata as { isOptimistic?: boolean }).isOptimistic) {
    // assistant-ui's placeholder while a job runs and no reply has streamed yet.
    body = <p className="live-pulse text-body font-medium">Thinking…</p>;
  } else {
    // Hierarchy: questions are semibold, status titles are small and semibold, replies are regular.
    const question = meta.card === "login" || meta.card === "brief";
    const status = meta.card === "creating";
    body = (
      <div className="text-body leading-relaxed text-text">
        <span className="sr-only">Replix: </span>
        {meta.card ? (
          <>
            {meta.card !== "activity" && text ? <Text text={text} className={cn(question && "font-semibold", status && "text-subheadline font-semibold")} /> : null}
            <Card project={project} meta={meta as CardMeta & { card: ChatCard }} />
          </>
        ) : (
          <MessagePrimitive.Parts components={{ Text: ({ text: t }) => <Text text={t} /> }} />
        )}
      </div>
    );
  }
  return (
    <MessagePrimitive.Root>
      <motion.div initial={animate ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
        {body}
      </motion.div>
    </MessagePrimitive.Root>
  );
}

/** A row of the thread: a stored chat message, or the reply streaming in. */
type Row = ChatMessage & { streaming?: boolean; last?: boolean; failed?: boolean };

const convertMessage = (m: Row): ThreadMessageLike => ({
  id: m.id,
  role: m.role === "user" ? "user" : m.role === "event" ? "system" : "assistant",
  content: m.text,
  ...(m.streaming ? { status: { type: "running" } } : {}),
  metadata: { custom: { card: m.card, key: m.key, retry: m.retry, last: m.last, failed: m.failed } },
});

/** Data part an attachment carries from the adapter (import) to onNew (use). */
const ASSET = "replix-asset";

function useChatRuntime(project: Workspace) {
  const chat = useDemoJob(project.id, "chat");
  const plan = useDemoJob(project.id, "plan");
  const talking = chat ?? plan;
  const id = project.id;

  const rows = useMemo<Row[]>(() => {
    // Cards that act on "now" (live log, Try again) only on their latest message;
    // an error is retryable only while nothing has been said after it.
    const lastOf = new Map<ChatCard, string>();
    for (const m of project.chat) if (m.card) lastOf.set(m.card, m.id);
    const lastSaid = [...project.chat].reverse().find((m) => m.role !== "event")?.id;
    const list: Row[] = project.chat.map((m, i) => {
      const last = m.card === "error" ? m.id === lastSaid : !!m.card && lastOf.get(m.card) === m.id;
      // A "Reading your code…" or "Creating your video" that ended in an error doesn't get a finished log.
      const failed = (m.card === "creating" || m.card === "activity") && project.chat.slice(i + 1).find((x) => x.role === "ai")?.card === "error";
      return last || failed ? { ...m, last, failed } : m;
    });
    // The reply streaming in. Its id is the job's, which the stored reply reuses when it's done.
    if (talking?.kind === "chat" && talking.text) list.push({ id: talking.jobId, role: "ai", text: talking.text, streaming: true });
    return list;
  }, [project.chat, talking]);

  const attachments = useMemo<AttachmentAdapter>(
    () => ({
      accept: "audio/*,.srt,.vtt,image/*",
      async add({ file }) {
        if (!orchestrator.assetKindFor(file)) {
          useStore.getState().addMessage(id, "ai", `I can use audio, .srt or .vtt captions, or an image. ${file.name} isn't one of those.`);
          throw new Error("Unsupported file");
        }
        return { id: generateId(), type: file.type.startsWith("image/") ? "image" : "file", name: file.name, contentType: file.type, file, status: { type: "requires-action", reason: "composer-send" } };
      },
      // On send: copy the file into the demo's assets (pathFor + importAsset), or read the logo.
      async send(a) {
        const asset = await orchestrator.prepareAsset(id, a.file, orchestrator.assetKindFor(a.file)!);
        return { ...a, status: { type: "complete" }, content: [{ type: "data", name: ASSET, data: asset }] };
      },
      async remove() {},
    }),
    [id],
  );

  return useExternalStoreRuntime<Row>({
    messages: rows,
    convertMessage,
    isRunning: !!talking,
    adapters: { attachments },
    onNew: async (m: AppendMessage) => {
      const text = m.content.map((p) => (p.type === "text" ? p.text : "")).join("").trim();
      const assets = (m.attachments ?? []).flatMap((a) => a.content.flatMap((p) => (p.type === "data" && p.name === ASSET ? [p.data as orchestrator.PreparedAsset] : [])));
      if (text) orchestrator.sendChat(id, text);
      else if (assets.length) useStore.getState().addMessage(id, "user", assets.map((a) => a.name).join(", "));
      for (const a of assets) useStore.getState().addMessage(id, "ai", orchestrator.applyAsset(id, a));
    },
  });
}

/** Composer buttons: attach, and send (filled once there's something to send). */
function ComposerActions() {
  const empty = useAuiState((s) => s.composer.isEmpty);
  const running = useAuiState((s) => s.thread.isRunning);
  const off = empty || running;
  return (
    <div className="flex items-center justify-between px-sm pb-sm pt-xs">
      <ComposerPrimitive.AddAttachment asChild multiple={false}>
        <IconButton label="Attach music, captions or a logo" size="regular">
          <Plus aria-hidden="true" weight="bold" className="size-4" />
        </IconButton>
      </ComposerPrimitive.AddAttachment>
      <ComposerPrimitive.Send asChild>
        <button
          type="submit"
          aria-label="Send"
          className={cn(
            "grid size-(--rx-control-md) pointer-coarse:size-(--rx-touch-target) place-items-center rounded-pill transition-[background-color,color,opacity] duration-(--rx-dur)",
            off ? "bg-surface-sunken text-subtle" : "bg-text text-bg hover:opacity-90",
          )}
        >
          <ArrowUp aria-hidden="true" weight="bold" className="size-4" />
        </button>
      </ComposerPrimitive.Send>
    </div>
  );
}

/** Files waiting to be sent, as small chips with a remove button. */
function Attachments() {
  const files = useAuiState((s) => s.composer.attachments);
  if (!files.length) return null;
  return (
    <ul className="flex flex-wrap gap-xs px-md pt-md" aria-label="Attached files">
      <ComposerPrimitive.Attachments>
        {({ attachment }) => (
          <li className="flex h-(--rx-control-md) max-w-full items-center gap-2xs rounded-pill border border-border bg-surface pl-md pr-2xs text-footnote text-text">
            <span className="min-w-0 truncate">{attachment.name}</span>
            <AttachmentPrimitive.Remove asChild>
              <button type="button" aria-label={`Remove ${attachment.name}`} className="grid size-5 place-items-center rounded-pill text-muted hover:bg-surface-muted hover:text-text">
                <X aria-hidden="true" weight="bold" className="size-3" />
              </button>
            </AttachmentPrimitive.Remove>
          </li>
        )}
      </ComposerPrimitive.Attachments>
    </ul>
  );
}

function Thread({ project }: { project: Workspace }) {
  const running = useAuiState((s) => s.thread.isRunning);
  // Messages that existed on mount don't animate in.
  const [initial] = useState(() => new Set(project.chat.map((m) => m.id)));
  return (
    <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
      <ThreadPrimitive.Viewport className="relative min-h-0 flex-1 overflow-y-auto px-xl py-xl" aria-live="polite">
        <div className="flex flex-col gap-xl">
          <ThreadPrimitive.Messages>{({ message }) => <Message project={project} message={message} animate={!initial.has(message.id)} />}</ThreadPrimitive.Messages>
        </div>
      </ThreadPrimitive.Viewport>

      <div className="shrink-0 px-md pb-md">
        <QuickReplies replies={quickReplies(project, running)} />
        <ComposerPrimitive.Root className="rounded-(--rx-composer-radius) border border-border bg-surface-muted transition-[border-color] duration-(--rx-dur) focus-within:border-selected-border">
          <Attachments />
          <label htmlFor="composer" className="sr-only">
            Message Replix
          </label>
          {/* Enter sends, Shift+Enter is a new line; grows to 8 lines, then scrolls. */}
          <ComposerPrimitive.Input
            id="composer"
            name="message"
            rows={1}
            maxRows={8}
            submitMode="enter"
            autoFocus={false}
            unstable_focusOnRunStart={false}
            placeholder="Reply to Replix…"
            className="composer-input block w-full resize-none bg-transparent px-lg pb-2xs pt-lg text-body text-text wrap-anywhere [word-break:break-word] placeholder:text-subtle focus:outline-none"
          />
          <ComposerActions />
        </ComposerPrimitive.Root>
      </div>
    </ThreadPrimitive.Root>
  );
}

export function ChatBar({ project, width, onResize, className }: { project: Workspace; className?: string; width: number; onResize: (w: number) => void }) {
  const runtime = useChatRuntime(project);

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
      <AssistantRuntimeProvider runtime={runtime}>
        <Thread project={project} />
      </AssistantRuntimeProvider>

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
