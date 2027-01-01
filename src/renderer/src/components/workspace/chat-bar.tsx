import { motion } from "motion/react";
import { ArrowUp, CaretDown, Check, CircleNotch, Lock, Sparkle, SquaresFour, Stop, X } from "@phosphor-icons/react/ssr";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AGENTS, DEFAULT_EFFORT, EFFORTS, FRAMES, IMAGE_TYPES, OPTION_KEYS, SIZES, agentModels, agentOf, frameOf, modelAgent, modelLabel, recommendedModel, voiceName } from "@shared/options";
import type { Agent, ChatMessage, Demo, OptionKey, Options, Step, Style, ToolsTab } from "@shared/types";
import { api } from "@/lib/api";
import { isApple } from "@/lib/commands";
import { WIDE, useMedia } from "@/lib/use-media";
import { captionPresets } from "@/lib/captions";
import { canSend, export4k, retry, send, stop, stopExport } from "@/lib/orchestrator";
import { agentCli, exportingNow, formatTime, lastCard, musicName, pendingRun, recentStyles, useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { navigate } from "@/router/navigation";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";
import { Segmented, arrowKeys } from "@/components/ui/controls";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/components/ui/cn";
import { StyleMenu, StylePicture, styleCount, styleOf, suggestedStyles } from "./style-picker";

// The chat, modelled on Claude's: plain assistant text, soft user bubbles
// with the settings they were sent with, progress (Stop while live), version, error and export cards,
// then the composer: one pill per option (yellow once set since the last
// Send), the reference images, the prompt, the style, the model, the effort and Send.
// Images dropped anywhere on the chat (or pasted) go with the next prompt.

/* ---------- pills ---------- */

/** Each option's pill: its name, the Tools tab it opens and its value as the pill reads it. */
const PILLS: Record<OptionKey, { name: string; tab: ToolsTab; value: (o: Options, style: Style) => string }> = {
  voice: { name: "Voice", tab: "audio", value: (o) => voiceName(o.voice) },
  // A user track by its name. Names change only on the Music page, which this page isn't mounted with.
  music: { name: "Music", tab: "audio", value: (o) => musicName(o.music, useStore.getState().tracks) },
  captions: { name: "Captions", tab: "captions", value: (o) => (o.captions ? (captionPresets.find((p) => p.value === o.captionPreset)?.label ?? "Custom") : "Off") },
  length: { name: "Length", tab: "video", value: (o) => (o.length ? `${o.length}s` : "Auto") },
  format: { name: "Format", tab: "video", value: (o) => o.format },
  fps: { name: "Frame rate", tab: "video", value: (o) => `${o.fps} fps` },
  autoZoom: { name: "Auto zoom", tab: "video", value: (o) => (o.autoZoom ? "On" : "Off") },
  frame: { name: "Frame", tab: "video", value: (o, style) => FRAMES.find((f) => f.id === frameOf(o, style))?.label ?? "None" },
};

const PILL = "inline-flex h-(--rx-control-md) max-w-full items-center gap-2xs whitespace-nowrap rounded-pill border bg-surface px-sm text-footnote";
const pill = (changed: boolean) => cn(PILL, changed ? "border-changed" : "border-border");

/** "Length: 60s", plus ", changed" for screen readers when it's yellow. */
const pillLabel = (k: OptionKey, o: Options, style: Style, changed: boolean) => `${PILLS[k].name}: ${PILLS[k].value(o, style)}${changed ? ", changed" : ""}`;

/** The pill's text. `label` (a sent pill has no aria-label of its own) replaces it for screen readers. */
function PillText({ k, o, style, label }: { k: OptionKey; o: Options; style: Style; label?: string }) {
  return (
    <>
      <span aria-hidden={!!label} className="text-subtle">
        {PILLS[k].name}
      </span>
      <span aria-hidden={!!label} className="min-w-0 truncate">
        {PILLS[k].value(o, style)}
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
  // The model menu is off while a run is live, so the demo's model is the run's.
  const steps = run.steps.length || !live ? run.steps : [{ label: run.kind === "make" ? `Starting ${agentOf(modelAgent(demo.model)).name}` : "Starting", done: false }];
  return (
    <div>
      <div className="flex min-h-(--rx-control-md) items-center justify-between">
        <p className="text-subheadline font-semibold text-text">
          {run.kind === "make" ? "Making" : "Rendering"} v{run.version}
        </p>
        {live ? <StopButton demo={demo} run={run} /> : null}
      </div>
      {run.kind === "make" && live ? <p className="text-footnote text-subtle">Takes about 20 minutes. Keep this window open until it's done.</p> : null}
      {run.kind === "render" ? (
        <p className="text-footnote text-subtle">Settings only, no agent runs.{live ? " Takes a few minutes." : null}</p>
      ) : null}
      {steps.length ? <StepList steps={steps} /> : null}
    </div>
  );
}

/** A run's or an export's steps: the done ones checked, the current one spinning. */
function StepList({ steps }: { steps: Step[] }) {
  return (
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
  );
}

function VersionCard({ demo, m }: { demo: Demo; m: Extract<ChatMessage, { role: "version" }> }) {
  const v = demo.versions.find((x) => x.number === m.version);
  const wide = useMedia(WIDE);
  const mine = useStore((s) => s.userStyles);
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
          <Tag className="bg-surface-sunken!">{styleOf(demo.style, mine).short}</Tag>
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

/** Export… › 4K of a version: its render's steps with Stop, then one line once saved; stopped or failed, Try again
 *  picks the file again and adds a new card (this one stays). Not a run: Send stays on while it runs. */
function ExportCard({ demo, m }: { demo: Demo; m: Extract<ChatMessage, { role: "export" }> }) {
  const stopping = useStore((s) => s.stopping.includes(m.id));
  const v = demo.versions.find((x) => x.number === m.version);
  if (m.status === "running") {
    const [w, h] = v ? SIZES[v.options.format] : [0, 0];
    return (
      <div>
        <div className="flex min-h-(--rx-control-md) items-center justify-between gap-sm">
          <p className="text-subheadline font-semibold text-text">
            Exporting v{m.version} in 4K{" "}
            {v ? (
              <span className="font-mono text-footnote font-normal text-subtle">
                · {w * 2}×{h * 2}
              </span>
            ) : null}
          </p>
          <Button
            variant="ghost"
            size="regular"
            aria-label={`Stop the 4K export of v${m.version}`}
            icon={<Stop aria-hidden="true" weight="fill" className="size-2.5" />}
            loading={stopping}
            loadingText="Stopping…"
            className="border border-border-strong hover:bg-surface-sunken"
            onClick={() => {
              void stopExport(demo.id, m.id);
              // The button goes away with the running card.
              document.getElementById("composer")?.focus();
            }}
          >
            Stop
          </Button>
        </div>
        {/* Until the first step arrives, a placeholder spins. */}
        <StepList steps={m.steps.length ? m.steps : [{ label: "Starting", done: false }]} />
      </div>
    );
  }
  if (m.status === "saved")
    return (
      <p className="flex flex-wrap items-center gap-sm text-body text-text">
        <Check aria-hidden="true" weight="bold" className="size-4 shrink-0" />
        v{m.version} in 4K is saved.
        <button type="button" onClick={() => m.path && void api.files.reveal(m.path)} className="font-medium text-text underline underline-offset-3">
          {isApple() ? "Show in Finder" : "Show in folder"}
        </button>
      </p>
    );
  return (
    <div className="flex flex-col items-start gap-sm">
      <p className="flex items-center gap-sm text-body text-text">
        {/* A stop isn't a failure: a neutral square, not the red X. */}
        {m.status === "stopped" ? (
          <>
            <Stop aria-hidden="true" weight="fill" className="size-3 shrink-0 text-subtle" />
            You stopped the 4K export of v{m.version}.
          </>
        ) : (
          <>
            <X aria-hidden="true" weight="bold" className="size-4 shrink-0 text-danger" />
            Couldn&rsquo;t export v{m.version} in 4K.
          </>
        )}
      </p>
      <p className="whitespace-pre-wrap text-footnote text-subtle">{m.status === "stopped" ? "Nothing was saved." : m.text}</p>
      {/* On every stopped or failed export card, but not while this version exports again: the resolution is known,
          so straight to the save dialog. */}
      {exportingNow(demo, m.version) ? null : (
        <Button variant="secondary" size="regular" onClick={() => void export4k(demo.id, m.version)}>
          Try again
        </Button>
      )}
    </div>
  );
}

function Message({ demo, m, last }: { demo: Demo; m: ChatMessage; last: boolean }) {
  const mine = useStore((s) => s.userStyles);
  switch (m.role) {
    case "user":
      return (
        <div className="flex flex-col items-end gap-xs">
          {m.images?.length ? (
            <div className="flex max-w-[88%] flex-wrap justify-end gap-xs">
              {m.images.map((p, i) => (
                <img key={p} src={api.files.url(p)} alt={`Reference image ${i + 1}`} draggable={false} className="size-16 rounded-sm border border-border object-cover" />
              ))}
            </div>
          ) : null}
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
                  {styleOf(m.style, mine).short}
                </span>
                <span className="sr-only">Style: {styleOf(m.style, mine).short}</span>
              </span>
            ) : null}
            {/* A message sent before frames existed has no frame, and no Frame pill. */}
            {OPTION_KEYS.filter((k) => k !== "frame" || m.options.frame).map((k) => (
              <span key={k} className={cn(pill(m.changed.includes(k)), "text-muted")}>
                <PillText k={k} o={m.options} style={m.style ?? demo.style} label={pillLabel(k, m.options, m.style ?? demo.style, m.changed.includes(k))} />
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
    case "export":
      return <ExportCard demo={demo} m={m} />;
  }
}

/** The demo's style, while it has no version and no run: a new demo, or after a failed or stopped v1 (then labelled).
 *  Three suggestions, then Browse for the rest. */
function StyleCards({ demo, onBrowse }: { demo: Demo; onBrowse: () => void }) {
  const setStyle = useStore((s) => s.setStyle);
  const demos = useStore((s) => s.demos);
  const mine = useStore((s) => s.userStyles);
  return (
    <>
      <div role="radiogroup" aria-label="Style" onKeyDown={arrowKeys} className="flex flex-col gap-sm">
        {demo.chat.length ? (
          <span aria-hidden="true" className="text-footnote font-semibold text-subtle">
            Style
          </span>
        ) : null}
        {suggestedStyles(demo.style, recentStyles(demos, mine)).map((id) => {
          const s = styleOf(id, mine);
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
              <StylePicture style={s.id} className="aspect-[16/10] w-full rounded-2xs" />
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
      <Button variant="ghost" icon={<SquaresFour aria-hidden="true" weight="bold" className="size-3.5" />} data-cmd="browse-styles" onClick={onBrowse} className="self-start pl-xs">
        Browse all {styleCount(mine)} styles
      </Button>
    </>
  );
}

function Thread({ demo, onBrowse }: { demo: Demo; onBrowse: () => void }) {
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
        {!demo.versions.length && !pendingRun(demo) ? <StyleCards demo={demo} onBrowse={onBrowse} /> : null}
      </div>
    </div>
  );
}

/* ---------- composer ---------- */

/** The style, model and effort buttons next to Send. */
const barMenuTrigger =
  "inline-flex h-(--rx-control-lg) items-center gap-2xs pl-sm pr-xs text-subheadline text-muted transition-colors duration-(--rx-dur) hover:bg-surface-sunken hover:text-text aria-expanded:bg-surface-sunken aria-expanded:text-text disabled:pointer-events-none disabled:opacity-45";

/** On the default model and effort in their menus, a size down from Tag's own. */
const recommended = (
  <Tag tone="accent" className="h-5! px-xs! text-caption!">
    <Sparkle aria-hidden="true" weight="fill" className="size-2.75" />
    Recommended
  </Tag>
);

/** The agent switch picks the list (Claude Code's models or Codex's); a row picks the demo's model, and so its agent. */
function ModelMenu({ demo, disabled }: { demo: Demo; disabled: boolean }) {
  const setModel = useStore((s) => s.setModel);
  const currentAgent = modelAgent(demo.model);
  const currentCli = useStore((s) => agentCli(s, currentAgent));
  // A model its CLI no longer lists keeps its name or id (its next run says what the CLI makes of it).
  const current = agentModels(currentAgent, currentCli).find((m) => m.id === demo.model) ?? { id: demo.model, agent: currentAgent, label: modelLabel(demo.model) };
  // The list's agent: the current model's whenever the menu opens; flipping the switch changes only the list.
  const [shown, setShown] = useState<Agent | null>(null);
  const agent = agentOf(shown ?? current.agent);
  const cli = useStore((s) => agentCli(s, agent.id));
  const installed = !!cli;
  return (
    <Menu
      label={`Model: ${current.label}`}
      disabled={disabled}
      header="Model"
      onOpenChange={(open) => !open && setShown(null)}
      controls={
        <>
          <div className="px-2xs pb-xs pt-2xs">
            <Segmented label="Agent" tone="subtle" stretch value={agent.id} options={AGENTS.map((a) => ({ value: a.id, label: a.name }))} onChange={setShown} />
          </div>
          {/* Nothing to pick: how to get it. The switch still shows it, so the other agent stays discoverable. */}
          {installed ? null : (
            <div className="px-sm pb-sm pt-md">
              <p className="text-subheadline font-semibold text-text">{agent.name} isn&rsquo;t installed</p>
              <p className="mt-2xs text-footnote text-subtle">
                Install it, run <code className="font-mono">{agent.bin}</code> once to sign in, then check again in Settings.
              </p>
              <Button variant="secondary" size="regular" className="mt-md" onClick={() => navigate("/settings")}>
                Open Settings
              </Button>
            </div>
          )}
        </>
      }
      footer={installed ? `Runs in your ${agent.name}. Settings-only changes don't use it.` : undefined}
      // Above the model button, flush with the composer's right edge (v6 screen 8). Codex can list many models: on
      // the side with more room, as tall as that room, scrolling past it (a short window).
      align="--composer"
      className="mt-md mb-sm w-70 max-h-[stretch] overflow-y-auto [position-try-order:most-height]"
      triggerClassName={barMenuTrigger}
      trigger={
        <>
          {current.label}
          <CaretDown aria-hidden="true" weight="bold" className="size-3" />
        </>
      }
      items={
        installed
          ? agentModels(agent.id, cli).map((m) => ({
              label: m.label,
              description: m.description,
              checked: m.id === current.id,
              // Where a new demo on this agent starts.
              tag: m.id === recommendedModel(agent.id, cli) ? recommended : undefined,
              onSelect: () => setModel(demo.id, m.id),
            }))
          : []
      }
    />
  );
}

function EffortMenu({ demo, disabled }: { demo: Demo; disabled: boolean }) {
  const setEffort = useStore((s) => s.setEffort);
  const current = EFFORTS.find((e) => e.id === demo.effort) ?? EFFORTS.find((e) => e.id === DEFAULT_EFFORT)!;
  return (
    <Menu
      // The button shows the level alone (room for Style in the 400px chat).
      label={`${current.label} effort`}
      disabled={disabled}
      header="Effort"
      // Where the model menu opens: above the buttons, flush with the composer's right edge.
      align="--composer"
      className="mt-md w-60"
      triggerClassName={barMenuTrigger}
      trigger={
        <>
          {current.label}
          <CaretDown aria-hidden="true" weight="bold" className="size-3" />
        </>
      }
      items={EFFORTS.map((e) => ({
        label: e.label,
        description: e.description,
        checked: e.id === current.id,
        tag: e.id === DEFAULT_EFFORT ? recommended : undefined,
        onSelect: () => setEffort(demo.id, e.id),
      }))}
    />
  );
}

/** Unsent prompts and reference images per demo, kept while the app runs (leaving a demo and coming back keeps the draft). */
const drafts = new Map<string, string>();
const imageDrafts = new Map<string, string[]>();

/** The draft's images (saved files), how many are still saving, and how to add (dropped or pasted files) and set them. */
type Attach = { images: string[]; pending: number; add: (files: FileList) => void; set: (images: string[]) => void };

function useAttach(demo: Demo): Attach {
  const [images, setDraft] = useState(() => imageDrafts.get(demo.id) ?? []);
  // Send waits for these: a picture still saving would miss the run and land in the next draft.
  // ponytail: per mount; leaving the demo mid-save and coming back forgets the count.
  const [pending, setPending] = useState(0);
  const set = (list: string[]) => (imageDrafts.set(demo.id, list), setDraft(list));
  const add = async (files: FileList) => {
    const all = [...files];
    const pictures = all.filter((f) => IMAGE_TYPES[f.type]);
    if (pictures.length < all.length) useToast.getState().show("Only PNG, JPEG, GIF and WebP images can be added.");
    setPending((n) => n + pictures.length);
    // One at a time, in order. Read from the map: the draft may have changed while one was saving.
    for (const f of pictures) {
      try {
        const path = await api.files.addImage({ projectId: demo.projectId, demoId: demo.id, type: f.type, data: await f.arrayBuffer() });
        set([...(imageDrafts.get(demo.id) ?? []), path]);
      } catch (e) {
        useToast.getState().show(`Couldn't add ${f.name}: ${(e as Error)?.message ?? e}`);
      } finally {
        setPending((n) => n - 1);
      }
    }
  };
  return { images, pending, add: (files) => void add(files), set };
}

function Composer({ demo, onPill, attach, onBrowse }: { demo: Demo; onPill: (tab: ToolsTab) => void; attach: Attach; onBrowse: () => void }) {
  const [text, setDraft] = useState(() => drafts.get(demo.id) ?? "");
  const setText = (t: string) => (drafts.set(demo.id, t), setDraft(t));
  const can = !attach.pending && canSend(demo, text, attach.images.length);
  const running = lastCard(demo)?.role === "run";
  const mine = useStore((s) => s.userStyles);
  const submit = () => {
    if (!can) return;
    send(demo.id, text, attach.images);
    setText("");
    attach.set([]);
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
              aria-label={pillLabel(k, demo.options, demo.style, demo.changed.includes(k))}
              onClick={() => onPill(PILLS[k].tab)}
              className={cn(pill(demo.changed.includes(k)), "text-text transition-[border-color] duration-(--rx-dur)", !demo.changed.includes(k) && "hover:border-border-strong")}
            >
              <PillText k={k} o={demo.options} style={demo.style} />
            </button>
          ))}
        </div>
        {attach.images.length ? (
          <ul aria-label="Reference images" className="flex flex-wrap gap-sm px-md pt-sm">
            {attach.images.map((p, i) => (
              <li key={p} className="relative">
                <img src={api.files.url(p)} alt={`Reference image ${i + 1}`} draggable={false} className="size-14 rounded-sm border border-border object-cover" />
                <button
                  type="button"
                  aria-label={`Remove reference image ${i + 1}`}
                  onClick={() => attach.set(attach.images.filter((x) => x !== p))}
                  className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-pill border border-border-strong bg-surface text-muted transition-colors duration-(--rx-dur) hover:text-text"
                >
                  <X aria-hidden="true" weight="bold" className="size-2.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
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
          onPaste={(e) => {
            if (!e.clipboardData.files.length) return;
            e.preventDefault();
            attach.add(e.clipboardData.files);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            submit();
          }}
          placeholder={attach.images.length ? "Say what the images are for…" : demo.versions.length || pendingRun(demo) ? "Ask for a change…" : "e.g. Sign up, create a project, then invite a teammate"}
          className="no-ring block max-h-44 w-full resize-none bg-transparent px-lg pb-2xs pt-sm text-body text-text wrap-anywhere [field-sizing:content] placeholder:text-subtle focus:outline-none"
        />
        <div className="flex items-center justify-end gap-2xs px-sm pb-sm">
          {/* The style is fixed from v1 on: then it's text, not a control. */}
          {demo.versions.length ? (
            <span title="A demo keeps the style of its first version. Start a new demo for another style." className="mr-auto inline-flex h-(--rx-control-lg) items-center gap-2xs pl-sm pr-xs text-subheadline text-muted">
              <Lock aria-hidden="true" weight="bold" className="size-3" />
              <span aria-hidden="true">{styleOf(demo.style, mine).short}</span>
              <span className="sr-only">Style: {styleOf(demo.style, mine).short}, locked</span>
            </span>
          ) : (
            <StyleMenu demo={demo} disabled={running} onBrowse={onBrowse} triggerClassName={cn(barMenuTrigger, "mr-auto")} />
          )}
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

const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

export function ChatBar({ demo, onPill }: { demo: Demo; onPill: (tab: ToolsTab) => void }) {
  const attach = useAttach(demo);
  const [over, setOver] = useState(false);
  // The style browser (app level, app-shell.tsx): from the thread's Browse button, the Style menu and ⌘/.
  const openStyleBrowser = useStore((s) => s.openStyleBrowser);
  const browse = () => openStyleBrowser({ demoId: demo.id });
  return (
    // Below `wide` the chat is one of the workspace's panes (full width); from `wide` it's the left column.
    <aside
      aria-label="Chat"
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setOver(true);
      }}
      // Leaving for a child isn't leaving the chat.
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(false);
        attach.add(e.dataTransfer.files);
      }}
      className="relative flex min-h-0 w-full shrink-0 flex-col bg-surface wide:w-(--rx-chat-w) wide:border-r wide:border-border"
    >
      <Thread demo={demo} onBrowse={browse} />
      <Composer demo={demo} onPill={onPill} attach={attach} onBrowse={browse} />
      {over ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-sm grid place-items-center rounded-md border-2 border-dashed border-selected-border bg-surface/90 p-lg text-center text-body font-semibold text-text">
          Drop images for {agentOf(modelAgent(demo.model)).name} to use as reference
        </div>
      ) : null}
    </aside>
  );
}
