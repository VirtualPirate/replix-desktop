import { motion } from "motion/react";
import { ArrowUp, CaretDown, Check, CircleNotch, Stop, X } from "@phosphor-icons/react/ssr";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AGENTS, agentLabel, EFFORTS, MODELS, OPTION_KEYS, STYLES, trackLabel, voiceName } from "@shared/options";
import type { Agent, ChatMessage, Demo, OptionKey, Options, Style, ToolsTab } from "@shared/types";
import { loadCodexModels } from "@/lib/agent-models";
import { navigate } from "@/router/navigation";
import { api } from "@/lib/api";
import { WIDE, useMedia } from "@/lib/use-media";
import { captionPresets } from "@/lib/captions";
import { canSend, retry, send, stop } from "@/lib/orchestrator";
import { formatTime, lastCard, pendingRun, useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";
import { arrowKeys } from "@/components/ui/controls";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/components/ui/cn";

// The chat, modelled on Claude's: plain assistant text, soft user bubbles
// with the settings they were sent with, progress (Stop while live), version and error cards,
// then the composer: one pill per option (yellow once set since the last
// Send), the prompt, the model, the effort and Send.

/* ---------- pills ---------- */

/** Each option's pill: its name, the Tools tab it opens and its value as the pill reads it. */
const PILLS: Record<OptionKey, { name: string; tab: ToolsTab; value: (o: Options) => string }> = {
  voice: { name: "Voice", tab: "audio", value: (o) => voiceName(o.voice) },
  music: { name: "Music", tab: "audio", value: (o) => trackLabel(o.music) },
  captions: { name: "Captions", tab: "captions", value: (o) => (o.captions ? (captionPresets.find((p) => p.value === o.captionPreset)?.label ?? "Custom") : "Off") },
  length: { name: "Length", tab: "video", value: (o) => (o.length ? `${o.length}s` : "Auto") },
  format: { name: "Format", tab: "video", value: (o) => o.format },
  fps: { name: "Frame rate", tab: "video", value: (o) => `${o.fps} fps` },
  autoZoom: { name: "Auto zoom", tab: "video", value: (o) => (o.autoZoom ? "On" : "Off") },
};

const PILL = "inline-flex h-(--rx-control-md) max-w-full items-center gap-2xs whitespace-nowrap rounded-pill border bg-surface px-sm text-footnote";
const pill = (changed: boolean) => cn(PILL, changed ? "border-changed" : "border-border");

const styleOf = (id: Style) => STYLES.find((s) => s.id === id) ?? STYLES[0];

/** "Length: 60s", plus ", changed" for screen readers when it's yellow. */
const pillLabel = (k: OptionKey, o: Options, changed: boolean) => `${PILLS[k].name}: ${PILLS[k].value(o)}${changed ? ", changed" : ""}`;

/** The pill's text. `label` (a sent pill has no aria-label of its own) replaces it for screen readers. */
function PillText({ k, o, label }: { k: OptionKey; o: Options; label?: string }) {
  return (
    <>
      <span aria-hidden={!!label} className="text-subtle">
        {PILLS[k].name}
      </span>
      <span aria-hidden={!!label} className="min-w-0 truncate">
        {PILLS[k].value(o)}
      </span>
      {label ? <span className="sr-only">{label}</span> : null}
    </>
  );
}

/* ---------- thread ---------- */

type Run = Extract<ChatMessage, { role: "run" }>;

/** On the live run card and under the preview's "Making v1…": reads Stopping… from the click until the run ends. */
export function StopButton({ demo, run }: { demo: Demo; run: Run }) {
  const stopping = useStore((s) => s.stopping.includes(run.id));
  return (
    <Button
      variant="ghost"
      size="regular"
      aria-label={`Stop ${run.kind === "make" ? "making" : "rendering"} v${run.version}`}
      icon={<Stop aria-hidden="true" weight="fill" className="size-2.5" />}
      loading={stopping}
      loadingText="Stopping…"
      className="border border-border-strong hover:bg-surface-sunken"
      onClick={() => {
        void stop(demo.id);
        // The button goes away with the run card.
        document.getElementById("composer")?.focus();
      }}
    >
      Stop
    </Button>
  );
}

function RunCard({ demo, run, live }: { demo: Demo; run: Run; live: boolean }) {
  // Until the first step arrives, a placeholder spins. A run that ended keeps the steps it finished.
  const steps = run.steps.length || !live ? run.steps : [{ label: run.kind === "make" ? `Starting ${agentLabel(run.agent ?? "claude")}` : "Starting", done: false }];
  return (
    <div>
      <div className="flex min-h-(--rx-control-md) items-center justify-between">
        <p className="text-subheadline font-semibold text-text">
          {run.kind === "make" ? "Making" : "Rendering"} v{run.version}
        </p>
        {live ? <StopButton demo={demo} run={run} /> : null}
      </div>
      {run.kind === "render" ? <p className="text-footnote text-subtle">Settings only, no agent runs.</p> : null}
      {steps.length ? (
        <ul className="mt-sm flex flex-col gap-sm rounded-md border border-border bg-surface p-md text-subheadline text-muted">
          {steps.map((s, i) => (
            <li key={i} className={cn("flex min-w-0 items-center gap-sm", !s.done && "text-text")}>
              <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center rounded-pill bg-surface-sunken text-text">
                {s.done ? <Check weight="bold" className="size-2.5" /> : <CircleNotch weight="bold" className="size-3 animate-spin" />}
              </span>
              <span className="min-w-0 truncate">
                {s.label}
                <span className="sr-only">{s.done ? ", done" : ", in progress"}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function VersionCard({ demo, m }: { demo: Demo; m: Extract<ChatMessage, { role: "version" }> }) {
  const v = demo.versions.find((x) => x.number === m.version);
  const wide = useMedia(WIDE);
  // The first version says where to go next; Tools is on the right only in a wide window.
  const next = demo.versions[0]?.number === m.version ? ` Ask for a change, or change a setting ${wide ? "on the right" : "in Tools"}.` : "";
  return (
    <div>
      <p className="text-body text-text">
        v{m.version} is ready.{next}
      </p>
      <div className="mt-sm overflow-hidden rounded-md border border-border bg-surface-muted">
        <div className="aspect-video bg-letterbox">{v ? <img src={api.files.url(v.thumb)} alt="" draggable={false} className="size-full object-contain" /> : null}</div>
        <p className="p-md text-subheadline font-semibold text-text">
          v{m.version}
          {v ? <span className="tabular font-mono"> · {formatTime(v.duration)} · {v.options.format}</span> : null}{" "}
          {/* Sunken: the card is already surface-muted, Tag's own fill. */}
          <Tag className="bg-surface-sunken!">{styleOf(demo.style).short}</Tag>
        </p>
      </div>
    </div>
  );
}

function ErrorCard({ demo, m, retryable }: { demo: Demo; m: Extract<ChatMessage, { role: "error" }>; retryable: boolean }) {
  return (
    <div className="flex flex-col items-start gap-sm">
      <p className="flex items-center gap-sm text-body text-text">
        {/* A stop isn't a failure: a neutral square, not the red X. */}
        {m.stopped ? (
          <>
            <Stop aria-hidden="true" weight="fill" className="size-3 shrink-0 text-subtle" />
            You stopped v{m.version}.
          </>
        ) : (
          <>
            <X aria-hidden="true" weight="bold" className="size-4 shrink-0 text-danger" />
            Couldn&rsquo;t make v{m.version}.
          </>
        )}
      </p>
      <p className="whitespace-pre-wrap text-footnote text-subtle">{m.text}</p>
      {retryable ? (
        <Button
          variant="secondary"
          size="regular"
          onClick={() => {
            retry(demo.id, m.id);
            // The button goes away with the new run card.
            document.getElementById("composer")?.focus();
          }}
        >
          Try again
        </Button>
      ) : null}
    </div>
  );
}

function Message({ demo, m, last }: { demo: Demo; m: ChatMessage; last: boolean }) {
  switch (m.role) {
    case "user":
      return (
        <div className="flex flex-col items-end gap-xs">
          {m.text ? (
            <p className="max-w-[88%] whitespace-pre-wrap wrap-anywhere rounded-md bg-surface-muted px-md py-sm text-body text-text">
              <span className="sr-only">You: </span>
              {m.text}
            </p>
          ) : null}
          <div role="group" aria-label="Sent with this message" className="flex max-w-[88%] flex-wrap justify-end gap-xs">
            {/* Before v1 only, never yellow. */}
            {m.style ? (
              <span className={cn(PILL, "border-border-strong text-muted")}>
                <span aria-hidden="true" className="text-subtle">
                  Style
                </span>
                <span aria-hidden="true" className="min-w-0 truncate">
                  {styleOf(m.style).short}
                </span>
                <span className="sr-only">Style: {styleOf(m.style).short}</span>
              </span>
            ) : null}
            {OPTION_KEYS.map((k) => (
              <span key={k} className={cn(pill(m.changed.includes(k)), "text-muted")}>
                <PillText k={k} o={m.options} label={pillLabel(k, m.options, m.changed.includes(k))} />
              </span>
            ))}
          </div>
        </div>
      );
    case "run":
      return <RunCard demo={demo} run={m} live={last} />;
    case "version":
      return <VersionCard demo={demo} m={m} />;
    case "error":
      // Only the latest error can be retried, and not while a run is in progress (its run card would be the latest).
      return <ErrorCard demo={demo} m={m} retryable={last} />;
  }
}

/** A tiny picture of each style (decoration). */
const PICTURE = "relative aspect-[16/10] w-full overflow-hidden rounded-2xs bg-letterbox before:absolute after:absolute";
const PICTURES: Record<Style, string> = {
  walkthrough:
    "before:inset-x-[8%] before:inset-y-[14%] before:rounded-[3px] before:bg-[linear-gradient(90deg,#e9ebf0_0_22%,#fff_22%)] before:shadow-[inset_0_6px_0_#dfe2e8] after:left-[58%] after:top-[52%] after:size-[7px] after:rounded-pill after:bg-[#111] after:shadow-[0_0_0_2px_#fff]",
  polished:
    "bg-[linear-gradient(135deg,#283a72,#5a3a7a_60%,#a0566e)] before:inset-[20%_16%_14%] before:rounded-[3px] before:bg-[linear-gradient(90deg,#e9ebf0_0_22%,#fff_22%)] before:shadow-[inset_0_5px_0_#dfe2e8,0_6px_14px_rgb(0_0_0/.45)] before:[transform:perspective(120px)_rotateY(-9deg)_rotateX(4deg)] after:right-[9%] after:top-[26%] after:h-[15%] after:w-[30%] after:rounded-pill after:bg-[#fff] after:shadow-[0_3px_8px_rgb(0_0_0/.4)]",
};

/** The demo's style, while it has no version and no run: a new demo, or after a failed or stopped v1 (then labelled). */
function StyleCards({ demo }: { demo: Demo }) {
  const setStyle = useStore((s) => s.setStyle);
  return (
    <div role="radiogroup" aria-label="Style" onKeyDown={arrowKeys} className="flex flex-col gap-sm">
      {demo.chat.length ? (
        <span aria-hidden="true" className="text-footnote font-semibold text-subtle">
          Style
        </span>
      ) : null}
      {STYLES.map((s) => {
        const on = s.id === demo.style;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={s.label}
            aria-describedby={`style-${s.id}`}
            tabIndex={on ? 0 : -1}
            onClick={() => setStyle(demo.id, s.id)}
            className={cn(
              "grid grid-cols-[104px_minmax(0,1fr)] items-center gap-md rounded-[12px] border p-sm text-left transition-[border-color,background-color] duration-(--rx-dur)",
              on ? "border-selected-border bg-selected-fill" : "border-border bg-surface-muted hover:border-border-strong",
            )}
          >
            <span aria-hidden="true" className={cn(PICTURE, PICTURES[s.id])} />
            <span className="min-w-0">
              <span className="block text-callout font-semibold text-text">{s.label}</span>
              <span id={`style-${s.id}`} className="mt-inset block text-footnote text-subtle">
                {s.description}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Thread({ demo }: { demo: Demo }) {
  const viewport = useRef<HTMLDivElement>(null);
  // Messages that existed on mount don't animate in.
  const [initial] = useState(() => new Set(demo.chat.map((m) => m.id)));
  const last = lastCard(demo);
  // New content (a message, a step) and a new size (the Chat pane shown, the composer growing, cards reflowing) keep the end in
  // view while the reader is at the end; scrolled up to read, they stay put until the user sends something.
  const atEnd = useRef(true);
  const lastTop = useRef(0);
  // A new run card means the user just sent (or tried again): follow from wherever they were.
  const runs = demo.chat.filter((m) => m.role === "run").length;
  const seenRuns = useRef(runs);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (runs > seenRuns.current) atEnd.current = true;
    seenRuns.current = runs;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [demo.chat]);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(() => atEnd.current && (el.scrollTop = el.scrollHeight));
    ro.observe(el);
    // The content too: cards reflow (and their frames resize) after a width change.
    ro.observe(el.firstElementChild!);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={viewport}
      role="log"
      aria-label="Conversation"
      onScroll={(e) => {
        // Only the reader scrolling up leaves the end; content growing under them (a pane widening) doesn't.
        const el = e.currentTarget;
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 48) atEnd.current = true;
        else if (el.scrollTop < lastTop.current) atEnd.current = false;
        lastTop.current = el.scrollTop;
      }}
      className="relative min-h-0 flex-1 overflow-y-auto px-lg pb-lg pt-2xl">
      {/* Once the conversation starts it sits on the composer. */}
      <div className={cn("flex min-h-full flex-col gap-lg", demo.chat.length > 0 && "justify-end")}>
        <p className="text-body font-semibold text-text">
          What video do you want? {demo.versions.length ? "Describe what it should show." : "Pick a style, then describe what it should show."}
        </p>
        {demo.chat.map((m) => (
          <motion.div key={m.id} initial={initial.has(m.id) ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
            <Message demo={demo} m={m} last={m === last} />
          </motion.div>
        ))}
        {!demo.versions.length && !pendingRun(demo) ? <StyleCards demo={demo} /> : null}
      </div>
    </div>
  );
}

/* ---------- composer ---------- */

/** The model and effort buttons next to Send. */
const barMenuTrigger =
  "inline-flex h-(--rx-control-lg) items-center gap-2xs pl-sm pr-xs text-subheadline text-muted transition-colors duration-(--rx-dur) hover:bg-surface-sunken hover:text-text aria-expanded:bg-surface-sunken aria-expanded:text-text disabled:pointer-events-none disabled:opacity-45";

function ModelMenu({ demo, disabled }: { demo: Demo; disabled: boolean }) {
  const setModel = useStore((s) => s.setModel);
  const models = useStore((s) => s.codexModels);
  const status = useStore((s) => s.modelStatus);
  const error = useStore((s) => s.modelError);
  const current = (demo.agent === "codex" ? models : MODELS).find((m) => m.id === demo.model);
  const selectedLabel = current?.label ?? (demo.model || "Choose model");
  const [agent, setAgent] = useState<Agent>(demo.agent);
  const cli = useStore((s) => agent === "claude" ? s.cli : s.codex);
  const name = agentLabel(agent);
  return (
    <Menu
      label={`Model: ${selectedLabel}`}
      disabled={disabled}
      onOpen={() => setAgent(demo.agent)}
      header={<>
        Model
        <div role="radiogroup" aria-label="Agent" className="mt-sm flex gap-2xs rounded-sm bg-surface-sunken p-2xs" onKeyDown={(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { arrowKeys(e); e.stopPropagation(); } }}>
          {AGENTS.map((a) => <button key={a.id} type="button" role="radio" aria-checked={agent === a.id} tabIndex={agent === a.id ? 0 : -1} onClick={() => setAgent(a.id)} className={cn("min-h-(--rx-control-md) flex-1 rounded-xs px-sm text-subheadline font-medium", agent === a.id ? "bg-surface text-text shadow-sm" : "text-muted")}>{a.label}</button>)}
        </div>
        {!cli ? <div className="py-lg text-subheadline font-normal">
          <p className="font-semibold text-text">{name} isn’t installed</p>
          <p className="mt-sm">Install it, run <code>{agent}</code> once to sign in, then check again in Settings.</p>
        </div> : null}
      </>}
      footer={cli ? <>
        {agent === "codex" && status === "loading" ? <p role="status">Loading models from Codex…</p> : null}
        {agent === "codex" && status === "error" ? <p role="alert">{error}</p> : null}
        {agent === "codex" && status === "ready" && demo.agent === "codex" && demo.model && !current ? <p>This saved model is unavailable. Choose a model to continue.</p> : null}
        <p>Runs in your {name}. Settings-only changes don’t use it.</p>
      </> : undefined}
      // Above the model button, flush with the composer's right edge (v6 screen 8).
      align="--composer"
      className="mt-md w-80 max-h-[min(70vh,560px)] overflow-y-auto [&_.rx-menu-description]:line-clamp-2"
      triggerClassName={barMenuTrigger}
      trigger={
        <>
          {selectedLabel}
          <CaretDown aria-hidden="true" weight="bold" className="size-3" />
        </>
      }
      items={cli ? [...(agent === "codex" ? models : MODELS).map((m) => ({
        label: m.label,
        description: m.description,
        checked: demo.agent === agent && m.id === demo.model,
        onSelect: () => setModel(demo.id, agent, m.id),
      })), ...(agent === "codex" && status !== "loading" ? [{ label: status === "error" ? "Retry models" : "Refresh models", onSelect: () => { void loadCodexModels(true); } }] : [])] : [{ label: "Open Settings", onSelect: () => navigate("/settings") }]}
    />
  );
}

function EffortMenu({ demo, disabled }: { demo: Demo; disabled: boolean }) {
  const setEffort = useStore((s) => s.setEffort);
  const models = useStore((s) => s.codexModels);
  const efforts = demo.agent === "codex" ? models.find((m) => m.id === demo.model)?.efforts ?? [] : EFFORTS;
  const current = efforts.find((e) => e.id === demo.effort) ?? { id: demo.effort, label: demo.effort || "Choose", description: "" };
  return (
    <Menu
      // The visible text, so voice control's "click High effort" finds it.
      label={`${current.label} effort`}
      disabled={disabled}
      header="Effort"
      // Where the model menu opens: above the buttons, flush with the composer's right edge.
      align="--composer"
      className="mt-md w-70 max-h-[min(70vh,560px)] overflow-y-auto [&_.rx-menu-description]:line-clamp-2"
      triggerClassName={barMenuTrigger}
      trigger={
        <>
          {current.label} effort
          <CaretDown aria-hidden="true" weight="bold" className="size-3" />
        </>
      }
      items={efforts.map((e) => ({
        label: e.label,
        description: e.description,
        checked: e.id === current.id,
        onSelect: () => setEffort(demo.id, e.id),
      }))}
    />
  );
}

/** Unsent prompts per demo, kept while the app runs (leaving a demo and coming back keeps the draft). */
const drafts = new Map<string, string>();

function Composer({ demo, onPill }: { demo: Demo; onPill: (tab: ToolsTab) => void }) {
  const [text, setDraft] = useState(() => drafts.get(demo.id) ?? "");
  const setText = (t: string) => (drafts.set(demo.id, t), setDraft(t));
  useStore((s) => s.modelStatus);
  useStore((s) => s.codexModels);
  const can = canSend(demo, text);
  const running = lastCard(demo)?.role === "run";
  const submit = () => {
    if (!can) return;
    send(demo.id, text);
    setText("");
    // A clicked Send turns off during the run: keep focus in the prompt box.
    document.getElementById("composer")?.focus();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="shrink-0 p-md"
    >
      <div
        style={{ anchorName: "--composer" }}
        className="rounded-(--rx-composer-radius) border border-border-strong bg-surface-muted transition-[border-color] duration-(--rx-dur) focus-within:border-selected-border"
      >
        <div role="group" aria-label="Settings sent with your message" className="flex flex-wrap gap-xs px-md pt-md">
          {OPTION_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              aria-label={pillLabel(k, demo.options, demo.changed.includes(k))}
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
          placeholder={demo.versions.length || pendingRun(demo) ? "Ask for a change…" : "e.g. Sign up, create a project, then invite a teammate"}
          className="no-ring block max-h-44 w-full resize-none bg-transparent px-lg pb-2xs pt-sm text-body text-text wrap-anywhere [field-sizing:content] placeholder:text-subtle focus:outline-none"
        />
        <div className="flex items-center justify-end gap-2xs px-sm pb-sm">
          <ModelMenu demo={demo} disabled={running} />
          <EffortMenu demo={demo} disabled={running} />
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

export function ChatBar({ demo, onPill }: { demo: Demo; onPill: (tab: ToolsTab) => void }) {
  return (
    // Below `wide` the chat is one of the workspace's panes (full width); from `wide` it's the left column.
    <aside aria-label="Chat" className="flex min-h-0 w-full shrink-0 flex-col bg-surface wide:w-(--rx-chat-w) wide:border-r wide:border-border">
      <Thread demo={demo} />
      <Composer demo={demo} onPill={onPill} />
    </aside>
  );
}
