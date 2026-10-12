import { motion } from "motion/react";
import { ArrowUp, CaretDown, Check, CircleNotch, X } from "@phosphor-icons/react/ssr";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { MODELS, OPTION_KEYS, trackLabel, voiceName } from "@shared/options";
import type { ChatMessage, Demo, OptionKey, Options, ToolsTab } from "@shared/types";
import { api } from "@/lib/api";
import { captionPresets } from "@/lib/captions";
import { canSend, retry, send } from "@/lib/orchestrator";
import { formatTime, lastCard, useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/components/ui/cn";

// The chat, modelled on Claude's: plain assistant text, soft user bubbles
// with the settings they were sent with, progress, version and error cards,
// then the composer: one pill per option (yellow once set since the last
// Send), the prompt, the model and Send. Width is user-adjustable.

export const CHAT_MIN = 320;
export const CHAT_MAX = 520;
/** Mirrors --rx-chat-w in tokens.css. */
export const CHAT_DEFAULT = 400;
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
  const [w, setW] = useState(readWidth);
  const set = (next: number) => {
    const v = Math.round(Math.min(CHAT_MAX, Math.max(CHAT_MIN, next)));
    setW(v);
    try {
      localStorage.setItem(WIDTH_KEY, String(v));
    } catch {}
  };
  return [w, set] as const;
}

/* ---------- pills ---------- */

/** Each option's pill: its name, the Tools tab it opens and its value as the pill reads it. */
const PILLS: Record<OptionKey, { name: string; tab: ToolsTab; value: (o: Options) => string }> = {
  voice: { name: "Voice", tab: "audio", value: (o) => voiceName(o.voice) },
  music: { name: "Music", tab: "audio", value: (o) => trackLabel(o.music) },
  captions: { name: "Captions", tab: "captions", value: (o) => (o.captions ? (captionPresets.find((p) => p.value === o.captionPreset)?.label ?? "Custom") : "Off") },
  length: { name: "Length", tab: "video", value: (o) => (o.length ? `${o.length}s` : "Auto") },
  format: { name: "Format", tab: "video", value: (o) => o.format },
  autoZoom: { name: "Auto zoom", tab: "video", value: (o) => (o.autoZoom ? "On" : "Off") },
};

const pill = (changed: boolean) =>
  cn("inline-flex h-(--rx-control-md) max-w-full items-center gap-2xs whitespace-nowrap rounded-pill border bg-surface px-sm text-footnote", changed ? "border-changed" : "border-border");

function PillText({ k, o }: { k: OptionKey; o: Options }) {
  return (
    <>
      <span className="text-subtle">{PILLS[k].name}</span>
      <span className="min-w-0 truncate">{PILLS[k].value(o)}</span>
    </>
  );
}

/* ---------- thread ---------- */

type Run = Extract<ChatMessage, { role: "run" }>;

function RunCard({ run, live }: { run: Run; live: boolean }) {
  // Until the first step arrives, a placeholder spins. A run that ended keeps the steps it finished.
  const steps = run.steps.length || !live ? run.steps : [{ label: run.kind === "make" ? "Starting Claude Code" : "Starting", done: false }];
  return (
    <div>
      <p className="text-subheadline font-semibold text-text">
        {run.kind === "make" ? "Making" : "Rendering"} v{run.version}
      </p>
      {run.kind === "render" ? <p className="text-footnote text-subtle">Settings only, Claude isn&rsquo;t used.</p> : null}
      {steps.length ? (
        <ul className="mt-sm flex flex-col gap-sm rounded-md border border-border bg-surface p-md text-subheadline text-muted">
          {steps.map((s, i) => (
            <li key={i} className={cn("flex min-w-0 items-center gap-sm", !s.done && "text-text")}>
              <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center rounded-pill bg-surface-sunken text-text">
                {s.done ? <Check weight="bold" className="size-2.5" /> : <CircleNotch weight="bold" className="size-3 animate-spin" />}
              </span>
              <span className="min-w-0 truncate">{s.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function VersionCard({ demo, m }: { demo: Demo; m: Extract<ChatMessage, { role: "version" }> }) {
  const v = demo.versions.find((x) => x.number === m.version);
  return (
    <div>
      <p className="text-body text-text">{m.text}</p>
      <div className="mt-sm overflow-hidden rounded-md border border-border bg-surface-muted">
        <div className="aspect-video bg-letterbox">{v ? <img src={api.files.url(v.thumb)} alt="" draggable={false} className="size-full object-contain" /> : null}</div>
        <p className="p-md text-subheadline font-semibold text-text">
          v{m.version}
          {v ? <span className="tabular font-mono"> · {formatTime(v.duration)} · {v.options.format}</span> : null}
        </p>
      </div>
    </div>
  );
}

function ErrorCard({ demo, m, retryable }: { demo: Demo; m: Extract<ChatMessage, { role: "error" }>; retryable: boolean }) {
  return (
    <div className="flex flex-col items-start gap-sm">
      <p className="flex items-center gap-sm text-body text-text">
        <X aria-hidden="true" weight="bold" className="size-4 shrink-0 text-danger" />
        Couldn&rsquo;t make v{m.version}.
      </p>
      <p className="whitespace-pre-wrap text-footnote text-subtle">{m.text}</p>
      {retryable ? (
        <Button variant="secondary" size="regular" onClick={() => retry(demo.id, m.id)}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

function Message({ demo, m, first, last }: { demo: Demo; m: ChatMessage; first: boolean; last: boolean }) {
  switch (m.role) {
    case "ai":
      // The opening question is semibold.
      return <p className={cn("whitespace-pre-wrap text-body text-text", first && "font-semibold")}>{m.text}</p>;
    case "user":
      return (
        <div className="flex flex-col items-end gap-xs">
          {m.text ? (
            <p className="max-w-[88%] whitespace-pre-wrap rounded-md bg-surface-muted px-md py-sm text-body text-text">
              <span className="sr-only">You: </span>
              {m.text}
            </p>
          ) : null}
          <div role="group" aria-label="Sent with this message" className="flex max-w-[88%] flex-wrap justify-end gap-xs">
            {OPTION_KEYS.map((k) => (
              <span key={k} className={cn(pill(m.changed.includes(k)), "text-muted")}>
                <PillText k={k} o={m.options} />
              </span>
            ))}
          </div>
        </div>
      );
    case "run":
      return <RunCard run={m} live={last} />;
    case "version":
      return <VersionCard demo={demo} m={m} />;
    case "error":
      // Only the latest error can be retried, and not while a run is in progress (its run card would be the latest).
      return <ErrorCard demo={demo} m={m} retryable={last} />;
  }
}

function Thread({ demo }: { demo: Demo }) {
  const viewport = useRef<HTMLDivElement>(null);
  // Messages that existed on mount don't animate in.
  const [initial] = useState(() => new Set(demo.chat.map((m) => m.id)));
  const last = lastCard(demo);
  // New content (a message, a step) scrolls to the end; so does a new size (the Chat pane shown, the composer growing).
  useLayoutEffect(() => {
    const el = viewport.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [demo.chat]);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(() => (el.scrollTop = el.scrollHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={viewport} aria-live="polite" className="min-h-0 flex-1 overflow-y-auto px-lg pb-lg pt-2xl">
      {/* Once the conversation starts it sits on the composer. */}
      <div className={cn("flex min-h-full flex-col gap-lg", demo.chat.length > 1 && "justify-end")}>
        {demo.chat.map((m, i) => (
          <motion.div key={m.id} initial={initial.has(m.id) ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
            <Message demo={demo} m={m} first={i === 0} last={m === last} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ---------- composer ---------- */

function ModelMenu({ demo, disabled }: { demo: Demo; disabled: boolean }) {
  const setModel = useStore((s) => s.setModel);
  const current = MODELS.find((m) => m.id === demo.model) ?? MODELS[0];
  return (
    <Menu
      floating
      label={`Model: ${current.label}`}
      disabled={disabled}
      header="Model"
      footer="Runs in your Claude Code. Settings-only changes don't use it."
      className="w-70"
      triggerClassName="inline-flex h-(--rx-control-lg) items-center gap-2xs pl-sm pr-xs text-subheadline text-muted transition-colors duration-(--rx-dur) hover:bg-surface-sunken hover:text-text aria-expanded:bg-surface-sunken aria-expanded:text-text disabled:pointer-events-none disabled:opacity-45"
      trigger={
        <>
          {current.label}
          <CaretDown aria-hidden="true" weight="bold" className="size-3" />
        </>
      }
      items={MODELS.map((m) => ({
        label: m.label,
        description: m.description,
        checked: m.id === current.id,
        onSelect: () => setModel(demo.id, m.id),
      }))}
    />
  );
}

function Composer({ demo, onPill }: { demo: Demo; onPill: (tab: ToolsTab) => void }) {
  const [text, setText] = useState("");
  const can = canSend(demo, text);
  const submit = () => {
    if (!can) return;
    send(demo.id, text);
    setText("");
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="shrink-0 p-md"
    >
      <div className="rounded-(--rx-composer-radius) border border-border-strong bg-surface-muted transition-[border-color] duration-(--rx-dur) focus-within:border-selected-border">
        <div role="group" aria-label="Settings sent with your message" className="flex flex-wrap gap-xs px-md pt-md">
          {OPTION_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-label={`${PILLS[k].name}: ${PILLS[k].value(demo.options)}`}
              onClick={() => onPill(PILLS[k].tab)}
              className={cn(pill(demo.changed.includes(k)), "text-text transition-[border-color] duration-(--rx-dur)", !demo.changed.includes(k) && "hover:border-border-strong")}
            >
              <PillText k={k} o={demo.options} />
            </button>
          ))}
        </div>
        <label htmlFor="composer" className="sr-only">
          Message
        </label>
        {/* Enter sends, Shift+Enter is a new line; grows to 8 lines, then scrolls. */}
        <textarea
          id="composer"
          name="message"
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            submit();
          }}
          placeholder={demo.versions.length ? "Ask for a change…" : "e.g. Sign up, create a project, then invite a teammate"}
          className="composer-input block max-h-44 w-full resize-none bg-transparent px-lg pb-2xs pt-sm text-body text-text wrap-anywhere [field-sizing:content] placeholder:text-subtle focus:outline-none"
        />
        <div className="flex items-center justify-end gap-2xs px-sm pb-sm">
          <ModelMenu demo={demo} disabled={lastCard(demo)?.role === "run"} />
          <button
            type="submit"
            aria-label="Send"
            disabled={!can}
            className={cn(
              "grid size-(--rx-control-lg) shrink-0 place-items-center rounded-pill transition-[background-color,color] duration-(--rx-dur) pointer-coarse:size-(--rx-touch-target)",
              can ? "bg-active text-on-active hover:bg-active/90" : "bg-surface-sunken text-subtle",
            )}
          >
            <ArrowUp aria-hidden="true" weight="bold" className="size-4" />
          </button>
        </div>
      </div>
    </form>
  );
}

export function ChatBar({ demo, width, onResize, onPill }: { demo: Demo; width: number; onResize: (w: number) => void; onPill: (tab: ToolsTab) => void }) {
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
    // Below `wide` the chat is one of the workspace's panes (full width); from `wide` it's the resizable left column,
    // capped at --rx-chat-compact-w until xl so the preview keeps room.
    <aside
      aria-label="Chat"
      className="relative flex min-h-0 w-full shrink-0 flex-col bg-surface wide:w-[min(var(--chat-w),var(--rx-chat-compact-w))] wide:border-r wide:border-border xl:w-(--chat-w)"
      style={{ "--chat-w": `${width}px` } as CSSProperties}
    >
      <Thread demo={demo} />
      <Composer demo={demo} onPill={onPill} />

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
        className="group absolute inset-y-0 -right-xs z-30 w-3 cursor-col-resize max-wide:hidden"
      >
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors duration-(--rx-dur) group-hover:bg-border-strong group-focus-visible:bg-selected-border" />
      </div>
    </aside>
  );
}
