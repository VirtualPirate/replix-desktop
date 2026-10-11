import { AnimatePresence, motion } from "motion/react";
import { ArrowsClockwise, FilmStrip, Plus, X } from "@phosphor-icons/react/ssr";
import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import { defaultTarget, mockName, mockScreens, targetLabel, type MockKind } from "@/lib/taskly";
import { formatTime, totalDuration } from "@/lib/storyboard";
import type { Scene, SceneFx } from "@shared/types";
import { captionColours, captionFills, captionFonts, captionPresets, captionWeights, captionStyles, fillColours } from "@/lib/captions";
import { useStore, videoFileName, voiceNames, type Workspace } from "@/lib/store";
import type { ToolsTab, VideoFormat, VideoSettings } from "@shared/types";
import { Button, IconButton } from "@/components/ui/button";
import { Segmented, SwitchButton } from "@/components/ui/controls";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { cn } from "@/components/ui/cn";
import { DownloadButton, ShareLinkButton } from "./video-actions";

// The inspector (Tools), laid out like a macOS inspector: 12px section
// titles, right-aligned 11px labels in a 72px column, 8px to the control,
// 12px between rows, filled 24px fields, 16px gutters, thin dividers.

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- compact primitives ---------- */

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-b border-border px-lg pb-lg pt-lg last:border-b-0">
      <div className="mb-md flex min-h-(--rx-control-md) items-center justify-between gap-sm">
        <h3 className="text-footnote font-semibold text-text">{title}</h3>
        {aside}
      </div>
      <div className="flex flex-col gap-md">{children}</div>
    </section>
  );
}

/** One inspector row: the label right-aligned in the label column, the control after it. */
function Row({ label, children, htmlFor }: { label: string; children: ReactNode; htmlFor?: string }) {
  return (
    <Field dense label={label} htmlFor={htmlFor}>
      {children}
    </Field>
  );
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return <Segmented label={label} value={value} options={options} onChange={onChange} size="regular" tone="subtle" className="flex w-full" mode="radio" />;
}

/** A switch with its label, in the control column (like a checkbox in a macOS inspector). */
function Toggle({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="grid min-h-(--rx-control-md) grid-cols-[var(--rx-panel-label-w)_minmax(0,1fr)] items-center gap-x-sm">
      <span aria-hidden="true" />
      <div className="flex min-w-0 items-center justify-between gap-sm">
        <label htmlFor={id} className="min-w-0 text-footnote text-text">
          {label}
        </label>
        <SwitchButton id={id} size="sm" checked={checked} onChange={onChange} />
      </div>
    </div>
  );
}

function Range({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <Row label={label} htmlFor={id}>
      <div className="flex items-center gap-md">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="rx-range min-w-0 flex-1" style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties} />
        <input
          aria-label={`${label} value`}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)));
          }}
          className="tabular h-(--rx-control-md) w-14 rounded-xs border border-transparent bg-surface-muted px-sm text-right font-mono text-footnote text-text transition-[border-color] duration-(--rx-dur) hover:border-border-strong focus:border-selected-border focus:outline-none"
        />
        {unit ? <span className="-ml-2xs w-4 text-caption text-subtle">{unit}</span> : null}
      </div>
    </Row>
  );
}

function ColourRow({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const custom = !options.some((o) => o.value.toLowerCase() === value.toLowerCase());
  return (
    <Row label={label}>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-xs">
        {options.map((o) => {
          const on = o.value.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.label}
              title={o.label}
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
    </Row>
  );
}

function FileChip({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-sm rounded-sm bg-surface-muted py-inset pl-md pr-inset text-footnote">
      <span className="min-w-0 flex-1 truncate text-text">{name}</span>
      <IconButton label={`Remove ${name}`} size="small" onClick={onRemove}>
        <X aria-hidden="true" weight="bold" className="size-3" />
      </IconButton>
    </div>
  );
}

function UploadButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-(--rx-control-md) w-full items-center justify-center gap-2xs rounded-sm border border-dashed border-border-strong text-footnote font-medium text-muted transition-[border-color,color,background-color] duration-(--rx-dur) hover:border-selected-border hover:bg-surface-muted hover:text-text"
    >
      <Plus aria-hidden="true" weight="bold" className="size-3.5" />
      {label}
    </button>
  );
}

function useFilePicker(accept: string, onFile: (f: File) => void) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept={accept}
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) onFile(f);
        e.target.value = "";
      }}
    />
  );
  return { open: () => ref.current?.click(), input };
}

/* ---------- export header ---------- */

const formats: { value: VideoFormat; label: string }[] = [
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "1:1", label: "1:1" },
];

function ExportBlock({ project }: { project: Workspace }) {
  const s = useStore.getState();
  const done = project.phase === "done";
  const total = totalDuration(project.scenes);
  return (
    <div className="flex flex-col gap-sm border-b border-border p-lg">
      <div className="flex items-center justify-between">
        <h2 className="text-footnote font-semibold text-text">{done && project.version ? `Version ${project.version}` : "Export"}</h2>
        <span className="tabular font-mono text-caption text-subtle">
          {formatTime(total)} · {project.brief.format}
        </span>
      </div>
      {done ? (
        <>
          <Segmented label="Format" value={project.brief.format} options={formats} onChange={(f) => s.setBrief(project.id, { format: f }, `Format set to ${f}`)} size="regular" tone="subtle" className="flex w-full" />
          <DownloadButton size="large" label="Download" className="w-full" fileName={videoFileName(project.name, project.demoName, project.version)} demoId={project.id} version={project.version} />
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-sm">
            <ShareLinkButton />
            <Button variant="secondary" data-cmd="update-video" disabled={!project.needsUpdate} icon={<ArrowsClockwise aria-hidden="true" weight="bold" className="size-3.5" />} onClick={() => s.startCreating(project.id)}>
              Update video
            </Button>
          </div>
          {project.needsUpdate ? (
            <p className="text-caption leading-4 text-muted">
              You changed this version. Updating saves it as v{Math.max(0, ...project.versions.map((v) => v.number)) + 1}; v{project.version} stays as it is.
            </p>
          ) : null}
        </>
      ) : (
        <Button variant="cta" size="large" className="w-full" data-cmd="create-video" icon={<FilmStrip aria-hidden="true" weight="bold" className="size-4" />} onClick={() => s.startCreating(project.id)}>
          Create demo video
        </Button>
      )}
    </div>
  );
}

/* ---------- tabs ---------- */

function SceneTab({ project, scene, index, picking, onPick }: { project: Workspace; scene: Scene; index: number; picking: boolean; onPick: () => void }) {
  const { updateScene, updateFx, resetScene } = useStore.getState();
  const id = project.id;
  const n = index + 1;
  const fx = (patch: Partial<SceneFx>, event: string) => updateFx(id, scene.id, patch, `Scene ${n}: ${event}`);
  const speed = scene.fx.speed ?? 1;

  return (
    <>
      <Section title={`Scene ${n}`}>
        <Row label="Title" htmlFor="scene-title">
          <Input tone="panel" id="scene-title" name="title" autoComplete="off" value={scene.title} onChange={(e) => updateScene(id, scene.id, { title: e.target.value }, `Scene ${n}: title changed`)} />
        </Row>
        <Row label="Screen" htmlFor="scene-screen">
          <Select
            tone="panel"
            id="scene-screen"
            name="screen"
            value={scene.screen}
            onChange={(e) => {
              const k = e.target.value as MockKind;
              updateScene(id, scene.id, { screen: k }, `Scene ${n}: screen set to ${mockName(k)}`);
            }}
          >
            {mockScreens.map((s) => (
              <option key={s.kind} value={s.kind}>
                {s.name}
              </option>
            ))}
          </Select>
        </Row>
        <Range label="Duration" unit="s" min={3} max={20} value={scene.duration} onChange={(v) => updateScene(id, scene.id, { duration: v }, `Scene ${n}: duration set to ${v}s`)} />
        <Row label="Speed">
          <Seg
            label="Speed"
            value={String(speed)}
            onChange={(v) => fx({ speed: Number(v) }, `speed set to ${v}x`)}
            options={[
              { value: "0.5", label: "0.5x" },
              { value: "1", label: "1x" },
              { value: "1.5", label: "1.5x" },
              { value: "2", label: "2x" },
            ]}
          />
        </Row>
        <Row label="Narration" htmlFor="scene-narration">
          <Textarea id="scene-narration" name="narration" rows={3} value={scene.narration} onChange={(e) => updateScene(id, scene.id, { narration: e.target.value }, `Scene ${n}: narration edited`)} tone="panel" />
        </Row>
      </Section>

      <Section title="Camera">
        <Row label="Zoom">
          <Seg
            label="Zoom"
            value={scene.fx.zoom}
            onChange={(v) => fx({ zoom: v }, `zoom set to ${cap(v)}`)}
            options={[
              { value: "off", label: "Off" },
              { value: "gentle", label: "Gentle" },
              { value: "strong", label: "Strong" },
            ]}
          />
        </Row>
        <Row label="Focus">
          <Seg
            label="Focus"
            value={picking || scene.fx.focusMode === "manual" ? "pick" : "auto"}
            onChange={(v) => (v === "auto" ? fx({ focusMode: "auto", target: scene.screen === scene.defaults.screen ? scene.defaults.fx.target : defaultTarget[scene.screen] }, "focus set to Auto") : onPick())}
            options={[
              { value: "auto", label: "Auto" },
              { value: "pick", label: picking ? "Click the preview…" : "Pick" },
            ]}
          />
        </Row>
        <Row label="Target">
          <p className="flex h-(--rx-control-md) items-center truncate rounded-xs bg-surface-muted px-md text-footnote text-text" title={targetLabel(scene.screen, scene.fx.target)}>
            {picking ? "Click an element in the preview" : targetLabel(scene.screen, scene.fx.target)}
          </p>
        </Row>
        <Row label="Transition">
          <Seg
            label="Transition"
            value={scene.fx.transition}
            onChange={(v) => fx({ transition: v }, `transition set to ${cap(v)}`)}
            options={[
              { value: "cut", label: "Cut" },
              { value: "fade", label: "Fade" },
              { value: "slide", label: "Slide" },
              { value: "zoom", label: "Zoom" },
            ]}
          />
        </Row>
      </Section>

      <Section title="Cursor">
        <Toggle id="fx-cursor" label="Show cursor" checked={scene.fx.cursor} onChange={(v) => fx({ cursor: v }, `cursor ${v ? "on" : "off"}`)} />
        <Row label="Click">
          <Seg
            label="Click effect"
            value={scene.fx.click}
            onChange={(v) => fx({ click: v }, `click effect set to ${cap(v)}`)}
            options={[
              { value: "none", label: "None" },
              { value: "ripple", label: "Ripple" },
              { value: "ring", label: "Ring" },
            ]}
          />
        </Row>
        <Toggle id="fx-highlight" label="Highlight clicked element" checked={scene.fx.highlight} onChange={(v) => fx({ highlight: v }, `highlight ${v ? "on" : "off"}`)} />
      </Section>

      <Section title="Callout">
        <Toggle id="fx-callout" label="Show callout" checked={scene.fx.callout} onChange={(v) => fx({ callout: v }, `callout ${v ? "on" : "off"}`)} />
        {scene.fx.callout ? (
          <>
            <Row label="Text" htmlFor="callout-text">
              <Input tone="panel" id="callout-text" name="callout" autoComplete="off" placeholder="Assign in one click…" value={scene.fx.calloutText} onChange={(e) => fx({ calloutText: e.target.value }, "callout text changed")} />
            </Row>
            <Row label="Position">
              <Seg
                label="Callout position"
                value={scene.fx.calloutPos}
                onChange={(v) => fx({ calloutPos: v }, `callout position set to ${cap(v)}`)}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "top", label: "Top" },
                  { value: "bottom", label: "Bottom" },
                ]}
              />
            </Row>
          </>
        ) : null}
      </Section>

      <div className="px-lg py-md">
        <Button variant="ghost" size="small" onClick={() => resetScene(id, scene.id)} disabled={scene.touched.length === 0}>
          Reset scene
        </Button>
      </div>
    </>
  );
}

const voices: { value: VideoSettings["voice"]; label: string }[] = [
  { value: "ava", label: "Ava (warm)" },
  { value: "leo", label: "Leo (calm)" },
  { value: "maya", label: "Maya (energetic)" },
  { value: "sam", label: "Sam (neutral)" },
  { value: "none", label: "No voiceover" },
];
const tracks: { value: VideoSettings["music"]; label: string }[] = [
  { value: "soft-focus", label: "Soft focus" },
  { value: "bright-start", label: "Bright start" },
  { value: "calm-drive", label: "Calm drive" },
  { value: "pulse", label: "Pulse" },
  { value: "none", label: "No music" },
];

function AudioTab({ project }: { project: Workspace }) {
  const { updateSettings } = useStore.getState();
  const s = project.settings;
  const set = (patch: Partial<VideoSettings>, event: string) => updateSettings(project.id, patch, event);
  const voiceFile = useFilePicker("audio/*", (f) => set({ voice: "upload", voiceFile: f.name }, `Added your voiceover: ${f.name}`));
  const musicFile = useFilePicker("audio/*", (f) => set({ music: "upload", musicFile: f.name }, `Added your music: ${f.name}`));

  return (
    <>
      <Section title="Voice">
        {voiceFile.input}
        <Row label="Voice" htmlFor="voice">
          <Select
            tone="panel"
            id="voice"
            value={s.voice}
            onChange={(e) => {
              const v = e.target.value as VideoSettings["voice"];
              set({ voice: v }, v === "upload" ? "Using your voiceover" : `Voice set to ${voiceNames[v]}`);
            }}
          >
            {s.voiceFile ? <option value="upload">Your voiceover</option> : null}
            {voices.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </Select>
        </Row>
        {s.voiceFile ? (
          <FileChip name={s.voiceFile} onRemove={() => set({ voice: s.voice === "upload" ? "ava" : s.voice, voiceFile: null }, "Removed your voiceover")} />
        ) : (
          <UploadButton label="Upload my voiceover" onClick={voiceFile.open} />
        )}
        <Row label="Speed">
          <Seg
            label="Voice speed"
            value={s.speed}
            onChange={(v) => set({ speed: v }, `Voice speed set to ${v}x`)}
            options={[
              { value: "0.8", label: "0.8x" },
              { value: "1", label: "1x" },
              { value: "1.2", label: "1.2x" },
            ]}
          />
        </Row>
        <Row label="Tone" htmlFor="tone">
          <Select tone="panel" id="tone" value={s.tone} onChange={(e) => set({ tone: e.target.value as VideoSettings["tone"] }, `Tone set to ${cap(e.target.value)}`)}>
            <option value="professional">Professional</option>
            <option value="friendly">Friendly</option>
            <option value="energetic">Energetic</option>
          </Select>
        </Row>
        <Range label="Volume" min={0} max={100} value={s.narrationVolume} onChange={(v) => set({ narrationVolume: v }, `Narration volume set to ${v}`)} />
      </Section>

      <Section title="Music">
        {musicFile.input}
        <Row label="Track" htmlFor="track">
          <Select
            tone="panel"
            id="track"
            value={s.music}
            onChange={(e) => {
              const v = e.target.value as VideoSettings["music"];
              set({ music: v }, v === "upload" ? "Using your music" : `Music set to ${tracks.find((t) => t.value === v)?.label}`);
            }}
          >
            {s.musicFile ? <option value="upload">Your music</option> : null}
            {tracks.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Row>
        {s.musicFile ? (
          <FileChip name={s.musicFile} onRemove={() => set({ music: s.music === "upload" ? "soft-focus" : s.music, musicFile: null }, "Removed your music")} />
        ) : (
          <UploadButton label="Upload my music" onClick={musicFile.open} />
        )}
        <Range label="Volume" min={0} max={100} value={s.musicVolume} onChange={(v) => set({ musicVolume: v }, `Music volume set to ${v}`)} />
        <Toggle id="duck" label="Lower music during narration" checked={s.duckMusic} onChange={(v) => set({ duckMusic: v }, `Lower music during narration ${v ? "on" : "off"}`)} />
      </Section>

      <Section title="Sound effects">
        <Seg
          label="Sound effects"
          value={s.soundEffects}
          onChange={(v) => set({ soundEffects: v }, `Sound effects set to ${cap(v)}`)}
          options={[
            { value: "auto", label: "Auto" },
            { value: "manual", label: "Manual" },
            { value: "off", label: "Off" },
          ]}
        />
      </Section>
    </>
  );
}

function PresetTile({ settings, preset, onPick }: { settings: VideoSettings; preset: (typeof captionPresets)[number]; onPick: () => void }) {
  const on = settings.captionPreset === preset.value;
  const st = captionStyles({ ...settings, ...preset.set, captionSize: 15 }, 1);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={`${preset.label} style`}
      onClick={onPick}
      className={cn(
        "flex flex-col items-center gap-xs rounded-sm border p-xs transition-[border-color,background-color] duration-(--rx-dur)",
        on ? "border-selected-border bg-selected-fill" : "border-border hover:border-border-strong",
      )}
    >
      <span className="theme-light grid h-10 w-full place-items-center overflow-hidden rounded-xs bg-surface-sunken">
        <span style={{ ...st.box, padding: st.box.padding ? "2px 6px" : undefined }}>
          <span style={st.text}>Aa</span>
        </span>
      </span>
      <span className="text-footnote text-muted">{preset.label}</span>
    </button>
  );
}

function CaptionsTab({ project }: { project: Workspace }) {
  const { updateSettings } = useStore.getState();
  const s = project.settings;
  const set = (patch: Partial<VideoSettings>, event: string) => updateSettings(project.id, { captionPreset: "custom", ...patch }, event);
  const subs = useFilePicker(".srt,.vtt", (f) => updateSettings(project.id, { subtitlesFile: f.name }, `Added your captions: ${f.name}`));
  const fillNeedsColour = s.captionFill === "solid" || s.captionFill === "highlight" || s.captionFill === "outline";
  const fillHasOpacity = s.captionFill === "solid" || s.captionFill === "glass" || s.captionFill === "highlight";

  return (
    <>
      <Section title="Captions" aside={<ToggleInline checked={s.captions} onChange={(v) => updateSettings(project.id, { captions: v }, `Captions ${v ? "on" : "off"}`)} />}>
        <div role="radiogroup" aria-label="Caption style" className="grid grid-cols-4 gap-xs">
          {captionPresets.map((p) => (
            <PresetTile key={p.value} settings={s} preset={p} onPick={() => updateSettings(project.id, { ...p.set, captionPreset: p.value }, `Caption style set to ${p.label}`)} />
          ))}
        </div>
      </Section>

      <Section title="Text">
        <Row label="Font" htmlFor="cap-font">
          <Select tone="panel" id="cap-font" value={s.captionFont} onChange={(e) => set({ captionFont: e.target.value as VideoSettings["captionFont"] }, `Caption font set to ${cap(e.target.value)}`)}>
            {captionFonts.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
        </Row>
        <Row label="Weight" htmlFor="cap-weight">
          <Select
            tone="panel"
            id="cap-weight"
            value={s.captionWeight}
            onChange={(e) => {
              const w = Number(e.target.value) as VideoSettings["captionWeight"];
              set({ captionWeight: w }, `Caption weight set to ${captionWeights.find((x) => x.value === w)?.label}`);
            }}
          >
            {captionWeights.map((w) => (
              <option key={w.value} value={w.value}>
                {w.label}
              </option>
            ))}
          </Select>
        </Row>
        <Range label="Size" unit="px" min={20} max={48} value={s.captionSize} onChange={(v) => set({ captionSize: v }, `Caption size set to ${v}px`)} />
        <Row label="Case">
          <Seg
            label="Case"
            value={s.captionCase}
            onChange={(v) => set({ captionCase: v }, v === "upper" ? "Captions in capitals" : "Captions in normal case")}
            options={[
              { value: "normal", label: "Aa" },
              { value: "upper", label: "AA" },
            ]}
          />
        </Row>
        <ColourRow label="Colour" value={s.captionColor} options={captionColours} onChange={(v) => set({ captionColor: v }, `Caption colour set to ${captionColours.find((c) => c.value === v)?.label ?? v}`)} />
      </Section>

      <Section title="Fill">
        <div role="radiogroup" aria-label="Fill" className="grid grid-cols-5 gap-inset rounded-xs bg-surface-muted p-inset">
          {captionFills.map((f) => {
            const on = s.captionFill === f.value;
            return (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ captionFill: f.value }, `Caption fill set to ${f.label}`)}
                className={cn(
                  "h-[calc(var(--rx-control-md)-2*var(--rx-space-inset))] min-w-0 rounded-2xs text-caption font-medium transition-[background-color,color] duration-(--rx-dur)",
                  on ? "bg-selected-fill text-text shadow-sm" : "text-muted hover:text-text",
                )}
              >
                {f.label}
              </button>
            );
          })}
        </div>
        {fillNeedsColour ? <ColourRow label="Fill colour" value={s.captionFillColor} options={fillColours} onChange={(v) => set({ captionFillColor: v }, "Caption fill colour changed")} /> : null}
        {fillHasOpacity ? <Range label="Opacity" unit="%" min={0} max={100} value={s.captionFillOpacity} onChange={(v) => set({ captionFillOpacity: v }, `Caption fill opacity set to ${v}%`)} /> : null}
      </Section>

      <Section
        title="Layout"
        aside={
          s.captionX || s.captionY ? (
            <button type="button" onClick={() => updateSettings(project.id, { captionX: 0, captionY: 0 }, "Caption offset reset")} className="text-footnote text-muted transition-colors duration-(--rx-dur) hover:text-text">
              Reset offset
            </button>
          ) : null
        }
      >
        <Row label="Position">
          <Seg
            label="Caption position"
            value={s.captionPosition}
            onChange={(v) => updateSettings(project.id, { captionPosition: v }, `Captions moved to ${cap(v)}`)}
            options={[
              { value: "top", label: "Top" },
              { value: "middle", label: "Middle" },
              { value: "bottom", label: "Bottom" },
            ]}
          />
        </Row>
        <Range label="X offset" unit="%" min={-40} max={40} value={s.captionX ?? 0} onChange={(v) => updateSettings(project.id, { captionX: v }, `Caption X offset set to ${v}%`)} />
        <Range label="Y offset" unit="%" min={-40} max={40} value={s.captionY ?? 0} onChange={(v) => updateSettings(project.id, { captionY: v }, `Caption Y offset set to ${v}%`)} />
      </Section>

      <Section title="Subtitles file">
        {subs.input}
        {s.subtitlesFile ? (
          <FileChip name={s.subtitlesFile} onRemove={() => updateSettings(project.id, { subtitlesFile: null }, "Removed your subtitles")} />
        ) : (
          <UploadButton label="Upload subtitles (.srt, .vtt)" onClick={subs.open} />
        )}
      </Section>
    </>
  );
}

function ToggleInline({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return <SwitchButton size="sm" label="Show captions" checked={checked} onChange={onChange} />;
}

export function readLogo(f: File, done: (url: string) => void) {
  if (f.size > 400_000) return done(URL.createObjectURL(f));
  const r = new FileReader();
  r.onload = () => done(String(r.result));
  r.readAsDataURL(f);
}

function BrandTab({ project }: { project: Workspace }) {
  const { updateSettings } = useStore.getState();
  const s = project.settings;
  const logo = useFilePicker("image/*", (f) =>
    readLogo(f, (url) => updateSettings(project.id, { brand: "upload", logoFile: f.name, logoUrl: url }, `Added your logo: ${f.name}`)),
  );
  return (
    <Section title="Logo">
      {logo.input}
      <Seg
        label="Logo"
        value={s.brand}
        onChange={(v) => {
          if (v === "upload") return s.logoUrl ? updateSettings(project.id, { brand: "upload" }, "Using your logo") : logo.open();
          updateSettings(project.id, { brand: v }, v === "none" ? "Removed branding" : `Brand set to the ${project.name} logo`);
        }}
        options={[
          { value: "none", label: "None" },
          { value: "default", label: project.name },
          { value: "upload", label: "Mine" },
        ]}
      />
      {s.logoFile ? (
        <FileChip name={s.logoFile} onRemove={() => updateSettings(project.id, { brand: s.brand === "upload" ? "none" : s.brand, logoFile: null, logoUrl: null }, "Removed your logo")} />
      ) : (
        <UploadButton label="Upload my logo" onClick={logo.open} />
      )}
      <p className="text-footnote leading-relaxed text-muted">
        {s.brand === "none" ? "No logo on the video. Add one if you want it." : "The logo sits small in the top-right corner and on the final scene."}
      </p>
    </Section>
  );
}

const TABS: { value: ToolsTab; label: string }[] = [
  { value: "scene", label: "Scene" },
  { value: "audio", label: "Audio" },
  { value: "captions", label: "Captions" },
  { value: "brand", label: "Brand" },
];

export function ToolsPanel({ project, picking, onPick, className }: { project: Workspace; picking: boolean; onPick: () => void; className?: string }) {
  const setTab = useStore((s) => s.setTab);
  const index = project.scenes.findIndex((s) => s.id === project.selectedSceneId);
  const scene = project.scenes[index];

  return (
    <aside aria-label="Tools" className={cn("relative flex h-full min-h-0 w-(--rx-tools-w) shrink-0 flex-col border-l border-border bg-surface max-lg:w-full max-lg:border-l-0", className)}>
      <ExportBlock project={project} />
      <div role="tablist" aria-label="Tools" className="flex shrink-0 items-center gap-inset border-b border-border px-md py-sm">
        {TABS.map((t) => {
          const on = project.tab === t.value;
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              id={`tools-tab-${t.value}`}
              aria-selected={on}
              aria-controls="tools-panel"
              onClick={() => setTab(project.id, t.value)}
              className={cn("relative h-(--rx-control-md) rounded-xs px-sm text-footnote font-semibold transition-colors duration-(--rx-dur)", on ? "text-text" : "text-muted hover:text-text")}
            >
              {/* Active tab: a solid pill that glides between tabs. */}
              {on ? <motion.span layoutId="tools-tab-pill" className="absolute inset-0 rounded-xs bg-selected-fill" transition={{ type: "spring", stiffness: 500, damping: 40 }} /> : null}
              <span className="relative">{t.label}</span>
            </button>
          );
        })}
      </div>
      <div id="tools-panel" role="tabpanel" aria-labelledby={`tools-tab-${project.tab}`} className="relative min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={project.tab === "scene" ? `scene-${scene?.id}` : project.tab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
            {project.tab === "scene" ? (
              scene ? (
                <SceneTab project={project} scene={scene} index={index} picking={picking} onPick={onPick} />
              ) : (
                <p className="p-lg text-subheadline text-muted">Select a scene in the timeline to edit it.</p>
              )
            ) : null}
            {project.tab === "audio" ? <AudioTab project={project} /> : null}
            {project.tab === "captions" ? <CaptionsTab project={project} /> : null}
            {project.tab === "brand" ? <BrandTab project={project} /> : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </aside>
  );
}
