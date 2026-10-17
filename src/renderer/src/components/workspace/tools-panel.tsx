import { motion } from "motion/react";
import { Play, Plus, Stop } from "@phosphor-icons/react/ssr";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FORMATS, FPS_RATES, LENGTH_MAX, LENGTH_MIN, LENGTHS, TRACKS, VOICES } from "@shared/options";
import type { CaptionStyle, Demo, Fps, Music, OptionKey, Options, ToolsTab, VideoFormat, Voice } from "@shared/types";
import { api } from "@/lib/api";
import { captionColours, captionFills, captionFonts, captionPresets, captionStyles, captionWeights, fillColours } from "@/lib/captions";
import { formatTime, useStore } from "@/lib/store";
import { CaptionOverlay } from "@/components/video/caption-overlay";
import { arrowKeys, Segmented, SwitchButton } from "@/components/ui/controls";
import { Field, Select } from "@/components/ui/input";
import { cn } from "@/components/ui/cn";

// The inspector (Tools), laid out like a macOS inspector: 12px section
// titles, right-aligned 11px labels in a 72px column, 8px to the control,
// 12px between rows, filled 24px fields, 16px gutters, thin dividers.
// Every edit turns its composer pill yellow (setOptions); only the next Send
// uses it, so editing stays allowed while a run is in progress.

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Set = (patch: Partial<Options>, key: OptionKey) => void;

/* ---------- compact primitives ---------- */

function Section({ title, children, aside }: { title: string; children?: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-b border-border px-lg pb-lg pt-lg last:border-b-0">
      <div className="mb-md flex min-h-(--rx-control-md) items-center justify-between gap-sm">
        <h2 className="text-footnote font-semibold text-text">{title}</h2>
        {aside}
      </div>
      <div className="flex flex-col gap-md">{children}</div>
    </section>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="text-footnote text-subtle">{children}</p>;

function Seg<T extends string>({ className, ...p }: { label: string; value: T | null; options: { value: T; label: string; name?: string }[]; onChange: (v: T) => void; className?: string }) {
  return <Segmented {...p} tone="subtle" className={cn("flex w-full", className)} />;
}

function Range({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  const id = useId();
  // What's typed counts on blur or Enter, clamped (like Custom length): typing "32" never passes through 3.
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const v = Math.round(Number(draft));
    if (draft?.trim() && Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
    setDraft(null);
  };
  return (
    <Field dense label={label} htmlFor={id}>
      <div className="flex items-center gap-md">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="rx-range min-w-0 flex-1" style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties} />
        <input
          aria-label={`${label} value`}
          type="number"
          min={min}
          max={max}
          value={draft ?? value}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          onBlur={commit}
          className={cn(numberField, "border-transparent text-right")}
        />
        {unit ? <span className="-ml-2xs w-4 text-caption text-subtle">{unit}</span> : null}
      </div>
    </Field>
  );
}

const numberField =
  "tabular h-(--rx-control-md) w-14 rounded-xs border bg-surface-muted px-sm font-mono text-footnote text-text transition-[border-color] duration-(--rx-dur) [appearance:textfield] placeholder:text-subtle hover:border-border-strong focus:border-selected-border focus:outline-none [&::-webkit-inner-spin-button]:appearance-none";

function ColourRow({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const custom = !options.some((o) => o.value.toLowerCase() === value.toLowerCase());
  return (
    <Field dense label={label}>
      {/* 6 colours and + per row in the 288px panel (v6 screens 2 and 3). */}
      <div role="radiogroup" aria-label={label} onKeyDown={arrowKeys} className="flex flex-wrap items-center gap-2xs">
        {options.map((o, i) => {
          const on = o.value.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.label}
              title={o.label}
              tabIndex={on || (custom && i === 0) ? 0 : -1}
              onClick={() => onChange(o.value)}
              className={cn("size-6 rounded-pill border-2 p-inset transition-[border-color] duration-(--rx-dur)", on ? "border-selected-border" : "border-transparent hover:border-border-strong")}
            >
              <span className="block size-full rounded-pill border border-border-strong" style={{ background: o.value }} />
            </button>
          );
        })}
        <label title="Custom colour" className={cn("relative size-6 cursor-pointer rounded-pill border-2 p-inset", custom ? "border-selected-border" : "border-transparent hover:border-border-strong")}>
          {/* Shows the picked colour once custom; otherwise a neutral "+" (no rainbow). */}
          <span
            className={cn("grid size-full place-items-center rounded-pill border border-border-strong text-muted", !custom && "border-dashed")}
            style={custom ? { background: value } : undefined}
          >
            {custom ? null : <Plus aria-hidden="true" weight="bold" className="size-3" />}
          </span>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={`Custom ${label.toLowerCase()}`} />
        </label>
      </div>
    </Field>
  );
}

/* ---------- Audio ---------- */

// A play button beside each menu previews what is picked, without changing an option:
// the voice's sample clip (resources/voice-samples) or the track's first 15 s.

type Sample = "voice" | "music";

/** Seconds of a track the preview plays; the last one fades out. */
const CLIP = 15;
// ponytail: one level for every track (all are -10 to -12 LUFS, so ≈ the render's -18 LUFS music
// alone); a much louder or quieter new track would need its own gain.
const MUSIC_VOLUME = 0.45;

const SAMPLE: Record<Sample, { label: string; title: string; error: string }> = {
  voice: { label: "Play voice sample", title: "Play sample", error: "Couldn't play this sample." },
  music: { label: "Play track", title: "Play first 15 seconds", error: "Couldn't play this track." },
};

/** One sound at a time. It stops on a second press, Escape, its end, or unmount (Tools tab or demo switch). */
function useSample() {
  const el = useRef<HTMLAudioElement | null>(null);
  const raf = useRef(0);
  const [playing, setPlaying] = useState<Sample | null>(null);
  const [time, setTime] = useState({ t: 0, total: 0 });
  const [failed, setFailed] = useState<Sample | null>(null);

  const halt = () => {
    cancelAnimationFrame(raf.current);
    el.current?.pause();
    el.current = null;
  };
  const stop = () => {
    halt();
    setPlaying(null);
  };
  useEffect(() => halt, []);

  const play = (kind: Sample, id: string) => {
    halt();
    setFailed(null);
    const a = new Audio(`rx-file://sample/${kind}/${id}`);
    a.volume = kind === "music" ? MUSIC_VOLUME : 1;
    el.current = a;
    // A stopped or replaced sound is no longer ours (pause() also rejects its pending play()).
    const fail = () => {
      if (el.current !== a) return;
      stop();
      setFailed(kind);
    };
    a.onerror = fail;
    a.onended = () => el.current === a && stop();
    a.play().catch(fail);
    setPlaying(kind);
    const tick = () => {
      if (el.current !== a) return;
      const t = a.currentTime;
      if (kind === "music") {
        if (t >= CLIP) return stop();
        a.volume = MUSIC_VOLUME * Math.min(1, CLIP - t);
      }
      // The clip's length once known (0:05 until then).
      setTime({ t, total: kind === "music" ? CLIP : a.duration || 5 });
      raf.current = requestAnimationFrame(tick);
    };
    tick();
  };

  /** A new pick clears the error; while its row plays it restarts with it (Off stops). */
  const picked = (kind: Sample, id: string) => {
    setFailed(null);
    if (playing === kind) id === "off" ? stop() : play(kind, id);
  };

  return { playing, time, failed, play, stop, picked };
}

/** [menu][play] and, under it, the progress line while it plays or the error. */
function Sampled({ kind, value, s, children }: { kind: Sample; value: string; s: ReturnType<typeof useSample>; children: ReactNode }) {
  const on = s.playing === kind;
  return (
    <>
      <div className="flex items-center gap-2xs">
        {children}
        <button
          type="button"
          aria-label={on ? "Stop" : SAMPLE[kind].label}
          title={SAMPLE[kind].title}
          disabled={value === "off"}
          onClick={() => (on ? s.stop() : s.play(kind, value))}
          className={cn(
            "grid size-(--rx-control-md) shrink-0 place-items-center rounded-xs border transition-[border-color,color] duration-(--rx-dur) focus-visible:border-selected-border focus-visible:outline-none enabled:hover:border-border-strong enabled:hover:text-text disabled:text-subtle disabled:opacity-45",
            on ? "border-selected-border bg-selected-fill text-text" : "border-transparent bg-surface-muted text-muted",
          )}
        >
          {on ? <Stop aria-hidden="true" weight="fill" className="size-2.5" /> : <Play aria-hidden="true" weight="fill" className="size-2.5" />}
        </button>
      </div>
      {on ? (
        <div className="flex items-center gap-sm">
          <div className="h-0.5 flex-1 overflow-hidden rounded-pill bg-surface-sunken">
            <div className="h-full bg-text" style={{ width: `${Math.min(100, (s.time.t / s.time.total) * 100)}%` }} />
          </div>
          <span className="tabular whitespace-nowrap font-mono text-caption text-subtle">
            {formatTime(s.time.t)} / {formatTime(s.time.total)}
          </span>
        </div>
      ) : s.failed === kind ? (
        <p className="text-footnote text-danger">{SAMPLE[kind].error}</p>
      ) : null}
    </>
  );
}

function AudioTab({ o, set }: { o: Options; set: Set }) {
  const s = useSample();
  return (
    // Escape stops a sample while focus is in this tab (not app-wide).
    <div onKeyDown={(e) => e.key === "Escape" && s.stop()}>
      <Section title="Voice">
        <Field dense label="Voice" htmlFor="voice">
          <Sampled kind="voice" value={o.voice} s={s}>
            <Select
              tone="panel"
              id="voice"
              value={o.voice}
              onChange={(e) => {
                set({ voice: e.target.value as Voice }, "voice");
                s.picked("voice", e.target.value);
              }}
              className="min-w-0 flex-1"
            >
              {VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </Select>
          </Sampled>
        </Field>
        <Note>Reads the captions aloud.</Note>
      </Section>
      <Section title="Music">
        <Field dense label="Track" htmlFor="track">
          <Sampled kind="music" value={o.music} s={s}>
            <Select
              tone="panel"
              id="track"
              value={o.music}
              onChange={(e) => {
                set({ music: e.target.value as Music }, "music");
                s.picked("music", e.target.value);
              }}
              className="min-w-0 flex-1"
            >
              {TRACKS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Sampled>
        </Field>
      </Section>
    </div>
  );
}

/* ---------- Captions ---------- */

/** The caption preview frame: the Format's ratio, 9:16 and 1:1 narrower and centred. */
const FRAME: Record<VideoFormat, string> = { "16:9": "aspect-video w-full", "9:16": "aspect-[9/16] w-36", "1:1": "aspect-square w-50" };

/** Before v1 a shimmer and a sample line; after it the latest version's clean frame, letterboxed, with its first caption. */
function CaptionPreview({ demo }: { demo: Demo }) {
  const o = demo.options;
  const v = demo.versions.at(-1);
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(e.contentRect.width, e.contentRect.height) / 540));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="flex flex-col gap-sm border-b border-border p-lg">
      <div ref={frame} className={cn("relative self-center overflow-hidden rounded-sm border border-(--rx-player-border) bg-letterbox", FRAME[o.format])}>
        {v ? <img src={api.files.url(v.frame)} alt="" draggable={false} className="absolute inset-0 size-full object-contain" /> : <div className="shimmer absolute inset-0" />}
        {scale ? <CaptionOverlay text={v ? v.caption : "Your captions will look like this."} settings={o} scale={scale} /> : null}
      </div>
      <p className="flex justify-between gap-sm text-caption text-subtle">
        <span>{!v ? "Sample, until v1 exists" : o.captions ? `First caption of v${v.number}` : "Captions off"}</span>
        <span className="font-mono">{o.format}</span>
      </p>
    </div>
  );
}

function PresetTile({ o, preset, onPick }: { o: CaptionStyle; preset: (typeof captionPresets)[number]; onPick: () => void }) {
  const on = o.captionPreset === preset.value;
  const st = captionStyles({ ...o, ...preset.set, captionSize: 15 }, 1);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={`${preset.label} style`}
      // A hand-edited style ("custom") has no tile: the first one is the Tab stop.
      tabIndex={on || (o.captionPreset === "custom" && preset === captionPresets[0]) ? 0 : -1}
      onClick={onPick}
      className={cn(
        "flex flex-col items-center gap-xs rounded-sm border px-inset py-xs transition-[border-color,background-color] duration-(--rx-dur)",
        on ? "border-selected-border bg-selected-fill" : "border-border hover:border-border-strong",
      )}
    >
      <span className="theme-light grid h-10 w-full place-items-center overflow-hidden rounded-xs bg-surface-sunken">
        <span style={{ ...st.box, padding: st.box.padding ? "2px 6px" : undefined }}>
          <span style={st.text}>Aa</span>
        </span>
      </span>
      <span className="max-w-full truncate text-caption text-muted">{preset.label}</span>
    </button>
  );
}

function CaptionsTab({ demo, set }: { demo: Demo; set: Set }) {
  const o = demo.options;
  const style = (patch: Partial<Options>) => set(patch, "captions");
  // A text or fill edit makes the style your own.
  const custom = (patch: Partial<Options>) => style({ captionPreset: "custom", ...patch });
  const fillNeedsColour = o.captionFill === "solid" || o.captionFill === "highlight" || o.captionFill === "outline";
  const fillHasOpacity = o.captionFill === "solid" || o.captionFill === "glass" || o.captionFill === "highlight";

  return (
    <>
      <CaptionPreview demo={demo} />
      <Section title="Captions" aside={<SwitchButton label="Show captions" checked={o.captions} onChange={(v) => style({ captions: v })} />}>
        <div role="radiogroup" aria-label="Caption style" onKeyDown={arrowKeys} className="grid grid-cols-4 gap-xs">
          {captionPresets.map((p) => (
            <PresetTile key={p.value} o={o} preset={p} onPick={() => style({ ...p.set, captionPreset: p.value })} />
          ))}
        </div>
      </Section>

      <Section title="Text">
        <Field dense label="Font" htmlFor="cap-font">
          <Select tone="panel" id="cap-font" value={o.captionFont} onChange={(e) => custom({ captionFont: e.target.value as CaptionStyle["captionFont"] })}>
            {captionFonts.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field dense label="Weight" htmlFor="cap-weight">
          <Select tone="panel" id="cap-weight" value={o.captionWeight} onChange={(e) => custom({ captionWeight: Number(e.target.value) as CaptionStyle["captionWeight"] })}>
            {captionWeights.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </Select>
        </Field>
        <Range label="Size" unit="px" min={20} max={48} value={o.captionSize} onChange={(v) => custom({ captionSize: v })} />
        <Field dense label="Case">
          <Seg
            label="Case"
            value={o.captionCase}
            onChange={(v) => custom({ captionCase: v })}
            options={[
              { value: "normal", label: "Aa", name: "Normal case" },
              { value: "upper", label: "AA", name: "Uppercase" },
            ]}
          />
        </Field>
        <ColourRow label="Colour" value={o.captionColor} options={captionColours} onChange={(v) => custom({ captionColor: v })} />
      </Section>

      <Section title="Fill">
        {/* Five segments: smaller text, so "Highlight" fits. */}
        <Seg label="Fill" value={o.captionFill} options={captionFills} onChange={(v) => custom({ captionFill: v })} className="[&>button]:px-0 [&>button]:text-caption" />
        {fillNeedsColour ? <ColourRow label="Fill colour" value={o.captionFillColor} options={fillColours} onChange={(v) => custom({ captionFillColor: v })} /> : null}
        {fillHasOpacity ? <Range label="Opacity" unit="%" min={0} max={100} value={o.captionFillOpacity} onChange={(v) => custom({ captionFillOpacity: v })} /> : null}
      </Section>

      <Section
        title="Layout"
        aside={
          o.captionX || o.captionY ? (
            <button
              type="button"
              onClick={(e) => {
                // The button goes away with the offset: focus moves on to the X offset slider.
                e.currentTarget.closest("section")?.querySelector<HTMLElement>("input[type=range]")?.focus();
                style({ captionX: 0, captionY: 0 });
              }}
              className="text-footnote text-muted transition-colors duration-(--rx-dur) hover:text-text">
              Reset offset
            </button>
          ) : null
        }
      >
        <Field dense label="Position">
          <Seg
            label="Caption position"
            value={o.captionPosition}
            onChange={(v) => style({ captionPosition: v })}
            options={(["top", "middle", "bottom"] as const).map((p) => ({ value: p, label: cap(p) }))}
          />
        </Field>
        <Range label="X offset" unit="%" min={-40} max={40} value={o.captionX} onChange={(v) => style({ captionX: v })} />
        <Range label="Y offset" unit="%" min={-40} max={40} value={o.captionY} onChange={(v) => style({ captionY: v })} />
      </Section>
    </>
  );
}

/* ---------- Video ---------- */

const lengths = LENGTHS.map((l) => ({ value: l === null ? "auto" : String(l), label: l === null ? "Auto" : `${l}s` }));

function VideoTab({ o, set }: { o: Options; set: Set }) {
  // What's typed in Custom; while it's there no preset is selected. It counts on blur or Enter, clamped to the range.
  const [draft, setDraft] = useState<string | null>(null);
  const preset = draft === null && LENGTHS.includes(o.length) ? (o.length === null ? "auto" : String(o.length)) : null;
  const take = (raw: string) => {
    const n = Math.round(Number(raw));
    if (raw.trim() && Number.isFinite(n)) set({ length: Math.min(LENGTH_MAX, Math.max(LENGTH_MIN, n)) }, "length");
  };
  return (
    <>
      <Section title="Length">
        <Seg
          label="Length"
          value={preset}
          options={lengths}
          onChange={(v) => {
            setDraft(null);
            set({ length: v === "auto" ? null : Number(v) }, "length");
          }}
        />
        <Field dense label="Custom" htmlFor="length-custom">
          <div className="flex items-center gap-sm">
            <input
              id="length-custom"
              aria-label="Custom length"
              type="number"
              inputMode="numeric"
              min={LENGTH_MIN}
              max={LENGTH_MAX}
              step={1}
              placeholder={`${LENGTH_MIN}–${LENGTH_MAX}`}
              value={draft ?? (preset ? "" : String(o.length))}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || draft === null) return;
                take(draft);
                setDraft(null);
              }}
              onBlur={() => {
                if (draft !== null) take(draft);
                setDraft(null);
              }}
              // A custom length in use reads as selected, like a preset.
              className={cn(numberField, !preset && draft === null ? "border-selected-border" : "border-transparent")}
            />
            <span className="text-caption text-subtle">s</span>
          </div>
        </Field>
        <Note>A new length asks your agent to retime the video.</Note>
      </Section>
      <Section title="Format">
        <Seg label="Format" value={o.format} options={FORMATS.map((f) => ({ value: f, label: f }))} onChange={(f) => set({ format: f }, "format")} />
        <Note>Your app fits inside the frame, with black bars.</Note>
      </Section>
      <Section title="Frame rate">
        <Seg label="Frame rate" value={String(o.fps)} options={FPS_RATES.map((f) => ({ value: String(f), label: `${f} fps` }))} onChange={(v) => set({ fps: Number(v) as Fps }, "fps")} />
        <Note>60 fps moves smoother. Rendering takes about a fifth longer.</Note>
      </Section>
      <Section title="Auto zoom" aside={<SwitchButton label="Auto zoom" checked={o.autoZoom} onChange={(v) => set({ autoZoom: v }, "autoZoom")} />}>
        <Note>Eases in on each click.</Note>
      </Section>
    </>
  );
}

/* ---------- panel ---------- */

const TABS: { value: ToolsTab; label: string }[] = [
  { value: "audio", label: "Audio" },
  { value: "captions", label: "Captions" },
  { value: "video", label: "Video" },
];

export function ToolsPanel({ demo }: { demo: Demo }) {
  const setTab = useStore((s) => s.setTab);
  const setOptions = useStore((s) => s.setOptions);
  const set: Set = (patch, key) => setOptions(demo.id, patch, key);

  return (
    <aside aria-label="Tools" className="relative flex h-full min-h-0 w-(--rx-tools-w) shrink-0 flex-col border-l border-border bg-surface max-wide:w-full max-wide:border-l-0">
      <div role="tablist" aria-label="Tools" onKeyDown={arrowKeys} className="flex shrink-0 items-center gap-inset border-b border-border px-md py-sm">
        {TABS.map((t) => {
          const on = demo.tab === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              id={`tools-tab-${t.value}`}
              aria-selected={on}
              aria-controls="tools-panel"
              tabIndex={on ? 0 : -1}
              onClick={() => setTab(demo.id, t.value)}
              className={cn("relative h-(--rx-control-md) rounded-xs px-sm text-footnote font-semibold transition-colors duration-(--rx-dur)", on ? "text-text" : "text-muted hover:text-text")}
            >
              {/* Active tab: a solid pill that glides between tabs. */}
              {on ? <motion.span layoutId="tools-tab-pill" className="absolute inset-0 rounded-xs bg-selected-fill" transition={{ type: "spring", stiffness: 500, damping: 40 }} /> : null}
              <span className="relative">{t.label}</span>
            </button>
          );
        })}
      </div>
      <div id="tools-panel" role="tabpanel" aria-labelledby={`tools-tab-${demo.tab}`} className="relative min-h-0 flex-1 overflow-y-auto">
        {/* No exit animation: the old tab's controls go at once, so Tab right after a switch lands in the new one. */}
        <motion.div key={demo.tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }}>
          {demo.tab === "audio" ? <AudioTab o={demo.options} set={set} /> : null}
          {demo.tab === "captions" ? <CaptionsTab demo={demo} set={set} /> : null}
          {demo.tab === "video" ? <VideoTab o={demo.options} set={set} /> : null}
        </motion.div>
      </div>
    </aside>
  );
}
