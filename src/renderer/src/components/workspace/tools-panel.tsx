import { motion } from "motion/react";
import { Check, CircleNotch, MagnifyingGlass, Play, Plus, Stop, WarningCircle, X } from "@phosphor-icons/react/ssr";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { FORMATS, FPS_RATES, FRAMES, LENGTH_MAX, LENGTH_MIN, LENGTHS, TRACKS, VOICES, frameFits, frameOf, isUserStyle } from "@shared/options";
import type { BuiltinStyle, CaptionStyle, Demo, Fps, Music, OptionKey, Options, Style, ToolsTab, VideoFormat, Voice } from "@shared/types";
import { api } from "@/lib/api";
import { hasFiles, pickFiles, useSample, type Sample } from "@/lib/music";
import { captionColours, captionFills, captionFonts, captionPresets, captionStyles, captionWeights, fillColours } from "@/lib/captions";
import { formatTime, useStore, type MusicImport } from "@/lib/store";
import { CaptionOverlay } from "@/components/video/caption-overlay";
import { FrameSample } from "./frame-sample";
import { IconButton } from "@/components/ui/button";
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
/** Styles whose page moves its own camera (no auto zoom) and colours its own bars: the Video tab's notes. */
const OWN_CAMERA: Partial<Record<BuiltinStyle, string>> = { launch: "A launch video", spotlight: "A spotlight video", neon: "A neon promo", airy: "An airy explainer", aurora: "An aurora teaser", halo: "A halo launch", kinetic: "A kinetic tour", sky: "A sky story" };
/** The Video tab's camera note, or null when auto zoom applies. A user style says so in its style.json (ownCamera). */
function cameraNote(style: Style, ownCamera: boolean) {
  if (isUserStyle(style)) return ownCamera ? "This style moves its own camera." : null;
  return OWN_CAMERA[style] ? `${OWN_CAMERA[style]} moves its own camera.` : null;
}
/** Only the walkthrough and polished skills draw a frame: the own-camera styles own their stage and a user style's skill
 *  draws none, so they get no Frame section and no sample still in the preview. */
export const drawsFrame = (style: Style) => !isUserStyle(style) && !OWN_CAMERA[style];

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

// The Voice and Music rows' play buttons preview the picked voice's sample clip or the picked track's first 15 s.
// One sound at a time (useSample), and playing never changes an option.

const SAMPLE: Record<Sample, { label: string; title: string; error: string }> = {
  voice: { label: "Play voice sample", title: "Play sample", error: "Couldn't play this sample." },
  music: { label: "Play track", title: "Play first 15 seconds", error: "Couldn't play this track." },
};

const PLAY =
  "grid size-(--rx-control-md) shrink-0 place-items-center rounded-xs border transition-[border-color,color] duration-(--rx-dur) focus-visible:border-selected-border focus-visible:outline-none enabled:hover:border-border-strong enabled:hover:text-text disabled:text-subtle disabled:opacity-45";
const PLAY_ON = "border-selected-border bg-selected-fill text-text";
const PlayIcon = ({ on }: { on: boolean }) => (on ? <Stop aria-hidden="true" weight="fill" className="size-2.5" /> : <Play aria-hidden="true" weight="fill" className="size-2.5" />);

/** A track's play button in the Music page's table: no fill until it plays. Never picks. */
export function PlayButton({ name, on, onClick }: { name: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={on ? "Stop" : `Play ${name}`}
      title={SAMPLE.music.title}
      onClick={(e) => {
        e.stopPropagation(); // the row's click picks
        onClick();
      }}
      className={cn(PLAY, on ? PLAY_ON : "border-transparent text-muted")}
    >
      <PlayIcon on={on} />
    </button>
  );
}

// Input's panel tone (ui/input.tsx), with a magnifier.
const SEARCH =
  "h-(--rx-control-md) w-full rounded-xs border border-transparent bg-surface-muted pl-2xl pr-sm text-footnote text-text transition-[border-color,box-shadow] duration-(--rx-dur) ease-rx placeholder:text-subtle hover:border-border-strong focus:border-selected-border focus:outline-none pointer-coarse:min-h-(--rx-touch-target)";

/** Search music: Yours on the Music page. */
export function MusicSearch({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={cn("relative flex items-center", className)}>
      <MagnifyingGlass aria-hidden="true" weight="bold" className="pointer-events-none absolute left-sm size-3 text-subtle" />
      <input type="search" aria-label="Search music" placeholder="Search music" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className={SEARCH} />
    </div>
  );
}

/** [menu][play] and, under it, the progress line while it plays or the error. */
function Sampled({ kind, value, s, children }: { kind: Sample; value: string; s: ReturnType<typeof useSample>; children: ReactNode }) {
  const on = s.on(kind);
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
          className={cn(PLAY, on ? PLAY_ON : "border-transparent bg-surface-muted text-muted")}
        >
          <PlayIcon on={on} />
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
      ) : s.didFail(kind) ? (
        <p className="text-footnote text-danger">{SAMPLE[kind].error}</p>
      ) : null}
    </>
  );
}

const stem = (file: string) => file.replace(/\.[^.]+$/, "");
// One compact line in the Music field's column: [icon 12px | name over a second line | Dismiss].
const IMPORT = "grid grid-cols-[--spacing(3)_minmax(0,1fr)_auto] items-start gap-xs text-footnote";

/** A file being added (spinner), or one that failed (until dismissed). Neither can be picked. */
function ImportRow({ item }: { item: MusicImport }) {
  const dismiss = useStore((st) => st.dismissImport);
  if (!item.error)
    return (
      <div aria-busy="true" className={IMPORT}>
        <CircleNotch aria-hidden="true" weight="bold" className="mt-inset size-3 animate-spin text-subtle" />
        <span className="min-w-0">
          <span title={item.name} className="block truncate text-text">
            {stem(item.name)}
          </span>
          <span className="block text-caption text-subtle">Adding… checking loudness</span>
        </span>
      </div>
    );
  return (
    <div role="alert" className={IMPORT}>
      <WarningCircle aria-hidden="true" weight="bold" className="mt-inset size-3 text-danger" />
      <span className="min-w-0">
        <span title={item.name} className="block truncate text-muted">
          {item.name}
        </span>
        <span className="block text-caption text-danger">{item.error}</span>
      </span>
      <IconButton label="Dismiss" onClick={() => dismiss(item.key)}>
        <X aria-hidden="true" weight="bold" className="size-3" />
      </IconButton>
    </div>
  );
}

const LINK = "text-footnote text-muted underline decoration-border-strong underline-offset-2 transition-colors duration-(--rx-dur) hover:text-text";

/** The Voice row's twin: Yours, the Replix library and Off in one select, with a play button. A track added here is picked. */
function MusicSection({ o, set, s }: { o: Options; set: Set; s: ReturnType<typeof useSample> }) {
  const tracks = useStore((st) => st.tracks);
  const imports = useStore((st) => st.imports);
  const addMusic = useStore((st) => st.addMusic);
  // A track removed from the library that this demo still picks: first in Yours until the demo picks another.
  const kept = tracks.find((t) => t.removed && t.id === o.music);
  const yours = [...(kept ? [kept] : []), ...tracks.filter((t) => !t.removed)];
  const pick = (id: Music) => set({ music: id }, "music");
  // Files added here (Add music… or a drop) are picked: the last one added.
  const add = (files: File[]) =>
    void addMusic(files).then((added) => {
      const t = added.at(-1);
      if (t) pick(t.id);
    });

  return (
    // Audio files dropped on the section are added to Yours.
    <div
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        add([...e.dataTransfer.files]);
      }}
    >
      <Section title="Music">
        <Field dense label="Music" htmlFor="music">
          <Sampled kind="music" value={o.music} s={s}>
            <Select
              tone="panel"
              id="music"
              value={o.music}
              onChange={(e) => {
                set({ music: e.target.value as Music }, "music");
                s.picked("music", e.target.value);
              }}
              className="min-w-0 flex-1"
            >
              {yours.length ? (
                <optgroup label="Yours">
                  {yours.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t === kept ? `${t.name} (removed)` : t.name}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              <optgroup label="Replix library">
                {TRACKS.filter((t) => t.id !== "off").map((t) => (
                  <option key={t.id} value={t.id}>
                    {`${t.label} (${t.mood?.toLowerCase()})`}
                  </option>
                ))}
              </optgroup>
              <option value="off">Off</option>
            </Select>
          </Sampled>
          {imports.map((item) => (
            <ImportRow key={item.key} item={item} />
          ))}
        </Field>
        <Note>Plays under the video, levelled to the voice.</Note>
        <div className="flex gap-md">
          <button type="button" onClick={() => pickFiles(add)} className={LINK}>
            Add music…
          </button>
          <a href="#/music" className={LINK}>
            Manage music…
          </a>
        </div>
        {!yours.length && !imports.length ? <Note>MP3, WAV, M4A, OGG or FLAC. Or drop a file here.</Note> : null}
      </Section>
    </div>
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
      <MusicSection o={o} set={set} s={s} />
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

/** Four cards, each a small sample still. The Laptop is off in 9:16. */
function FrameSection({ o, style, changed, set }: { o: Options; style: Style; changed: boolean; set: Set }) {
  const frame = frameOf(o, style);
  const wide = frameFits("laptop", o.format);
  const note = !wide ? "Laptop needs a wide video, so it is off in 9:16." : changed ? "A new frame asks the agent to re-render the video." : FRAMES.find((f) => f.id === frame)?.description;
  return (
    <Section title="Frame">
      <div role="radiogroup" aria-label="Frame" onKeyDown={arrowKeys} className="grid grid-cols-2 gap-sm">
        {FRAMES.map((f) => {
          const on = f.id === frame;
          const off = !frameFits(f.id, o.format);
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={on}
              // Not `disabled`: it stays a stop for the arrow keys, which would otherwise end at the card before it.
              aria-disabled={off}
              tabIndex={on ? 0 : -1}
              onClick={() => (off ? undefined : set({ frame: f.id }, "frame"))}
              className={cn(
                "relative flex flex-col gap-xs rounded-sm border p-2xs pb-sm text-left transition-[border-color,background-color] duration-(--rx-dur)",
                on ? "border-selected-border bg-selected-fill" : "border-border bg-surface-muted",
                !off && !on && "hover:border-border-strong",
              )}
            >
              <FrameSample style="polished" frame={f.id} className={cn("rounded-xs", off && "opacity-40")} />
              <b className={cn("px-2xs text-footnote font-semibold text-text", off && "opacity-40")}>{f.label}</b>
              {off ? <small className="-mt-2xs px-2xs text-caption text-subtle">Not in 9:16</small> : null}
              {on ? (
                <span aria-hidden="true" className="absolute right-sm top-sm grid size-4.5 place-items-center rounded-pill bg-active text-on-active">
                  <Check weight="bold" className="size-2.5" />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <Note>{note}</Note>
    </Section>
  );
}

function VideoTab({ o, style, frameChanged, set }: { o: Options; style: Style; frameChanged: boolean; set: Set }) {
  const camera = cameraNote(style, useStore((s) => !!s.userStyles.find((x) => x.id === style)?.ownCamera));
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
        <Note>A new length asks the agent to retime the video.</Note>
      </Section>
      <Section title="Format">
        <Seg label="Format" value={o.format} options={FORMATS.map((f) => ({ value: f, label: f }))} onChange={(f) => set({ format: f }, "format")} />
        <Note>{camera ? "The video fits inside the frame, with bars in its background colour." : "Your app fits inside the frame, with black bars."}</Note>
      </Section>
      <Section title="Frame rate">
        <Seg label="Frame rate" value={String(o.fps)} options={FPS_RATES.map((f) => ({ value: String(f), label: `${f} fps` }))} onChange={(v) => set({ fps: Number(v) as Fps }, "fps")} />
        <Note>60 fps moves smoother. Rendering takes about a fifth longer.</Note>
      </Section>
      {/* A launch, spotlight, neon, airy, aurora, halo, kinetic or sky video's page (or a user style's that says so) moves its own camera (its timeline's `camera`), so the render skips auto zoom. */}
      {camera ? (
        <Section title="Auto zoom">
          <Note>{camera}</Note>
        </Section>
      ) : (
        <Section title="Auto zoom" aside={<SwitchButton label="Auto zoom" checked={o.autoZoom} onChange={(v) => set({ autoZoom: v }, "autoZoom")} />}>
          <Note>Eases in on each click.</Note>
        </Section>
      )}
      {/* Those styles own their stage, and a user style draws no frame: nothing to pick. */}
      {drawsFrame(style) ? <FrameSection o={o} style={style} changed={frameChanged} set={set} /> : null}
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
          {demo.tab === "video" ? <VideoTab o={demo.options} style={demo.style} frameChanged={!!demo.versions.length && demo.changed.includes("frame")} set={set} /> : null}
        </motion.div>
      </div>
    </aside>
  );
}
