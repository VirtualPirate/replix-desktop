import { AnimatePresence, motion } from "motion/react";
import { FolderSimple } from "@phosphor-icons/react/ssr";
import { useEffect, useState } from "react";
import { fileCountFor, sourceLabel, useStore, type Workspace } from "@/lib/store";
import type { VideoFormat } from "@shared/types";
import { formatTime, sceneStart, targetLabel, totalDuration, viewOf } from "@/lib/storyboard";
import { useAnalysisJob, useDemoJob } from "@/lib/jobs";
import { reimagineScene, retry } from "@/lib/orchestrator";
import { usePlayback } from "@/lib/playback";
import { ViewThumb } from "@/components/views/view-thumb";
import { VersionVideo } from "@/components/video/version-video";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/controls";
import { cn } from "@/components/ui/cn";
import { LoginChoice } from "./login-choice";
import { Node, NodeCanvas, type Edge } from "./node-canvas";
import { Preview } from "./preview";
import { Timeline } from "./timeline";
import { AddSceneDialog } from "./add-scene";
import { DownloadButton } from "./video-actions";

/* ---------------- shared nodes ---------------- */

function SourceNode({ project }: { project: Workspace }) {
  return (
    <Node id="source" label="Source" className="w-[180px] shrink-0">
      <div className="flex flex-col gap-md p-lg">
        <span className="grid size-10 place-items-center rounded-md bg-surface-muted text-text">
          <FolderSimple aria-hidden="true" weight="duotone" className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-subheadline font-semibold">{project.code.value || sourceLabel(project)}</p>
          {fileCountFor(project) ? <p className="tabular font-mono text-footnote text-muted">{fileCountFor(project)} files</p> : null}
        </div>
      </div>
    </Node>
  );
}

// The canvas section is a size container: node layouts stack when the canvas
// (not the window) is narrow, e.g. on phones or beside the chat and tools.
const canvasPad = "px-xl py-3xl @xl:px-4xl @xl:py-4xl";

/* ---------------- understanding + login ---------------- */

/** Shimmer tiles while Claude Code is still transcribing screens. */
const PLACEHOLDERS = 6;

function Analysing({ project }: { project: Workspace }) {
  const job = useAnalysisJob(project.projectId);
  const views = job?.views ?? [];
  const counters = [
    ["Screens", job?.counts?.screens ?? views.length],
    ["Features", job?.counts?.features ?? 0],
    ["Flows", job?.counts?.workflows ?? 0],
  ] as const;
  // Until it finishes we don't know how many views are coming: keep a few placeholders, then one.
  const waiting = job ? Math.max(views.length < PLACEHOLDERS ? PLACEHOLDERS - views.length : 1, 0) : 0;
  // Reading failed: say so here too (the chat may be hidden on narrow windows).
  const last = [...project.chat].reverse().find((m) => m.role !== "event");
  const failed = !job && last?.card === "error" && last.retry === "analyze";
  return (
    <NodeCanvas edges={[{ from: "source", to: "screens" }]} className={cn("grid grid-cols-1 items-start gap-4xl @xl:grid-cols-[180px_minmax(0,1fr)] @xl:gap-6xl", canvasPad)}>
      <SourceNode project={project} />
      <Node id="screens" label="Reading your code">
        <div className="flex flex-wrap items-center justify-between gap-md border-b border-border px-lg py-md">
          <h1 className="text-body font-semibold">What Replix found in your codebase</h1>
          <ul className="flex flex-wrap gap-xs" aria-label="Found so far" aria-live="polite">
            {counters.map(([label, value]) => (
              <li key={label} className="flex items-baseline gap-xs rounded-pill bg-surface-muted px-md py-2xs">
                <span className="tabular font-mono text-subheadline font-semibold">{value}</span>
                <span className="text-footnote text-muted">{label}</span>
              </li>
            ))}
          </ul>
        </div>
        {failed ? (
          <div className="flex flex-wrap items-center justify-between gap-md border-b border-border px-lg py-md">
            <p className="text-footnote text-muted">Replix couldn't finish reading your code.</p>
            <Button size="regular" variant="secondary" onClick={() => retry(project.id, "analyze")}>
              Try again
            </Button>
          </div>
        ) : null}
        <ol className="grid grid-cols-[repeat(auto-fill,minmax(var(--rx-tile-min),1fr))] gap-sm p-lg">
          {views.map((v) => (
            <li key={v.id}>
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                <ViewThumb src={v.image} />
                <p className="mt-xs truncate px-2xs text-footnote text-muted">{v.name}</p>
              </motion.div>
            </li>
          ))}
          {/* Before the job starts or after it failed, the tiles stay still. */}
          {Array.from({ length: job ? waiting : PLACEHOLDERS }, (_, i) => (
            <li key={`wait-${i}`} aria-hidden="true">
              <div className={cn("aspect-video rounded-sm", job ? "shimmer" : "bg-surface-muted")} />
              <div className={cn("mt-xs h-4 w-2/3 rounded-pill", job ? "shimmer" : "bg-surface-muted")} />
            </li>
          ))}
        </ol>
      </Node>
    </NodeCanvas>
  );
}

type StatKey = "screens" | "features" | "workflows";

function ProductNode({ project, compact = false }: { project: Workspace; compact?: boolean }) {
  const addEvent = useStore((s) => s.addEvent);
  const [open, setOpen] = useState<StatKey | null>(null);
  const a = project.analysis!;
  const stats: { key: StatKey; label: string; items: string[] }[] = [
    { key: "screens", label: "screens", items: a.screens.map((s) => s.name) },
    { key: "features", label: "features", items: a.features.map((f) => f.name) },
    { key: "workflows", label: "flows", items: a.workflows.map((w) => `${w.name} · ${w.steps} steps`) },
  ];
  return (
    <Node id="product" label="What Replix found in your codebase" className={compact ? "w-full max-w-[340px]" : undefined}>
      {compact ? (
        <div className="flex items-center gap-md p-md">
          <ViewThumb src={a.views[0]?.image} className="w-28 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-subheadline font-semibold">{a.productName}</p>
            <p className="truncate text-footnote text-muted">{a.summary}</p>
            <p className="tabular mt-2xs font-mono text-footnote text-subtle">
              {a.screens.length} screens · {a.features.length} features
            </p>
          </div>
        </div>
      ) : (
      <div className="p-xl">
        <ViewThumb src={a.views[0]?.image} className="mb-lg" />
        <h1 className="text-large-title font-semibold tracking-tight">
          {a.productName}, {a.summary}
        </h1>
        {(
          <>
            <ul className="mt-lg flex flex-wrap gap-xs">
              {stats.map((s) => (
                <li key={s.key}>
                  <Chip
                    size="regular"
                    selected={open === s.key}
                    aria-expanded={open === s.key}
                    onClick={() => {
                      setOpen(open === s.key ? null : s.key);
                      if (open !== s.key) addEvent(project.id, "stat", `You opened ${s.items.length} ${s.label}`);
                    }}
                  >
                    <span className="tabular font-mono font-semibold">{s.items.length}</span>
                    <span className="text-muted">{s.label}</span>
                  </Chip>
                </li>
              ))}
            </ul>
            <AnimatePresence initial={false}>
              {open ? (
                <motion.ul
                  key={open}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mt-md grid grid-cols-2 gap-x-lg gap-y-2xs overflow-hidden text-subheadline text-muted"
                >
                  {stats.find((s) => s.key === open)!.items.map((it) => (
                    <li key={it} className="truncate">
                      {it}
                    </li>
                  ))}
                </motion.ul>
              ) : null}
            </AnimatePresence>
          </>
        )}
      </div>
      )}
    </Node>
  );
}

function FeaturesNode({ project }: { project: Workspace }) {
  const a = project.analysis!;
  const features = a.features;
  const imageFor = (screenId: string) => viewOf(a, a.screens.find((x) => x.id === screenId)?.view ?? screenId)?.image;
  return (
    <Node id="features" label="Features">
      <ul className="flex flex-col divide-y divide-border">
        {features.map((f) => (
          <li key={f.id} className="flex items-center gap-md px-md py-md">
            <ViewThumb src={imageFor(f.screenId)} className="w-20 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-subheadline font-semibold">{f.name}</p>
              <p className="truncate text-footnote text-muted">{f.description}</p>
            </div>
          </li>
        ))}
      </ul>
    </Node>
  );
}

export function UnderstandCanvas({ project }: { project: Workspace }) {
  if (!project.analysis) return <Analysing project={project} />;
  const login = project.phase === "login";
  const edges: Edge[] = login
    ? [
        { from: "source", to: "product" },
        { from: "product", to: "signin" },
        { from: "product", to: "features" },
      ]
    : [
        { from: "source", to: "product" },
        { from: "product", to: "features" },
      ];
  return (
    <NodeCanvas edges={edges} className={cn("grid grid-cols-1 items-start gap-4xl @3xl:grid-cols-[180px_minmax(0,0.9fr)_minmax(0,1.1fr)] @3xl:gap-5xl", canvasPad)}>
      <SourceNode project={project} />
      <ProductNode project={project} />
      <div className="flex min-w-0 flex-col gap-4xl">
        {login ? (
          <Node id="signin" label="Sign in" active>
            <div className="p-lg">
              <h2 className="text-body font-semibold">How should Replix sign in to {project.name}?</h2>
              <p className="mb-md mt-2xs text-subheadline text-muted">Replix needs to get past the sign-in screen to film.</p>
              <LoginChoice project={project} compact />
            </div>
          </Node>
        ) : null}
        <FeaturesNode project={project} />
      </div>
    </NodeCanvas>
  );
}

/* ---------------- brief ---------------- */

const lengths = [15, 30, 60, 90];
const purposes = ["Product tour", "Onboarding", "Launch", "Feature update", "Sales"];
const formats: { value: VideoFormat; label: string }[] = [
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
  { value: "1:1", label: "1:1" },
];

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-sm @md:flex-row @md:items-center @md:gap-lg">
      <span className="w-16 shrink-0 font-mono text-footnote uppercase tracking-wider text-subtle">{label}</span>
      <div className="flex flex-wrap gap-xs">{children}</div>
    </div>
  );
}

export function BriefCanvas({ project, onPick, waiting }: { project: Workspace; onPick: (prompt: string) => void; waiting: boolean }) {
  const setBrief = useStore((s) => s.setBrief);
  const b = project.brief;
  return (
    <NodeCanvas
      edges={[
        { from: "source", to: "product" },
        { from: "product", to: "brief" },
      ]}
      className={cn("mx-auto flex min-h-full w-full max-w-(--rx-brief-w) flex-col justify-center gap-5xl", canvasPad)}
    >
      <div className="flex flex-col items-center gap-4xl @xl:flex-row @xl:items-start @xl:justify-center @xl:gap-5xl">
        <SourceNode project={project} />
        <ProductNode project={project} compact />
      </div>
      <Node id="brief" label="Brief" active>
        <div className="@container flex flex-col gap-xl p-xl">
          <div>
            <h1 className="text-large-title font-semibold tracking-tight">Suggested video plan</h1>
            <p className="mt-2xs text-subheadline text-muted">Describe it in the chat, or start from one of these.</p>
          </div>
          <ul className="grid gap-sm @lg:grid-cols-2">
            {(project.analysis?.suggestions ?? []).map((s) => (
              <li key={s.label}>
                <button
                  type="button"
                  disabled={waiting}
                  onClick={() => {
                    setBrief(project.id, { seconds: s.seconds, purpose: s.purpose });
                    onPick(`${s.label} · ${s.seconds}s`);
                  }}
                  className="flex h-full w-full flex-col gap-2xs rounded-md border border-border bg-surface-muted p-lg text-left transition-[border-color,background-color] duration-(--rx-dur) hover:border-border-strong hover:bg-surface-sunken disabled:opacity-50"
                >
                  <span className="flex items-center justify-between gap-sm text-subheadline font-semibold">
                    {s.label}
                    <span className="tabular font-mono text-footnote font-normal text-muted">{s.seconds}s</span>
                  </span>
                  <span className="text-footnote text-muted">{s.prompt}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-md border-t border-border pt-lg">
            <ChipRow label="Length">
              {lengths.map((l) => (
                <Chip key={l} size="regular" selected={b.seconds === l} onClick={() => setBrief(project.id, { seconds: l }, `Length set to ${l}s`)}>
                  <span className="tabular font-mono">{l}s</span>
                </Chip>
              ))}
            </ChipRow>
            <ChipRow label="Format">
              <Segmented label="Format" value={b.format} options={formats} onChange={(f) => setBrief(project.id, { format: f }, `Format set to ${f}`)} size="regular" />
            </ChipRow>
            <ChipRow label="Purpose">
              {purposes.map((p) => (
                <Chip key={p} size="regular" selected={b.purpose === p} onClick={() => setBrief(project.id, { purpose: p }, `Purpose set to ${p}`)}>
                  {p}
                </Chip>
              ))}
            </ChipRow>
          </div>
          {waiting ? (
            <p className="text-subheadline text-muted" aria-live="polite">
              Planning your scenes…
            </p>
          ) : null}
        </div>
      </Node>
    </NodeCanvas>
  );
}

/* ---------------- storyboard / creating / done ---------------- */

export function StoryboardCanvas({ project, picking, onPicked }: { project: Workspace; picking: boolean; onPicked: () => void }) {
  const s = useStore.getState();
  const creating = project.phase === "creating";
  const done = project.phase === "done";
  // The film (or teaser render) job: progress, the scene being filmed, how many are done.
  const job = useDemoJob(project.id);
  const cr = creating ? (job && (job.kind === "film" || job.kind === "render") ? job : { pct: 0, filming: 0, filmed: 0 }) : null;
  const views = project.analysis?.views ?? [];
  const version = project.versions.find((v) => v.number === project.version);
  // Done and unchanged: the real rendered video. Edited since, or picking a focus target: the storyboard preview.
  const video = done && !project.needsUpdate && !picking && version?.video ? version.video : null;
  const total = totalDuration(project.scenes);
  const selectedIndex = project.scenes.findIndex((x) => x.id === project.selectedSceneId);
  const { seek } = usePlayback.getState();
  const selected = project.scenes[selectedIndex];
  // "Add a scene" dialog. A new key per opening gives it fresh state.
  const [adding, setAdding] = useState({ open: false, at: 0, key: 0 });

  const jump = (i: number) => {
    let t = 0;
    for (let k = 0; k < i; k++) t += project.scenes[k].duration;
    seek(t + 0.001);
  };

  // While creating, the preview shows whichever scene is being filmed.
  const filming = cr ? cr.filming : -1;
  useEffect(() => {
    if (filming < 0) return;
    let t = 0;
    for (let k = 0; k < filming; k++) t += project.scenes[k].duration;
    const end = t + (project.scenes[filming]?.duration ?? 0);
    usePlayback.getState().seek(t + 0.001);
    usePlayback.getState().play();
    // Filming a scene takes far longer than the scene: loop it rather than play on into unfilmed ones.
    return usePlayback.subscribe((pb) => {
      if (pb.playing && (pb.time >= end || pb.time < t)) pb.seek(t + 0.001);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filming]);

  const label = done ? "Final video" : creating ? "Filming" : "Preview";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-md px-2xl pb-lg pt-lg">
      {/* Header: mono label on the left, status capsule (and Download once done) on the right. */}
      <div className="flex flex-wrap items-center gap-md">
        <div className="min-w-0">
          <p className="font-mono text-caption uppercase tracking-wider text-subtle">
            {label} · {project.brief.format}
          </p>
          <h1 className="mt-2xs text-body font-semibold tracking-tight">
            {done ? (
              <>
                {project.demoName} · <span className="tabular font-mono">v{project.version}</span>
              </>
            ) : creating ? (
              "Creating your video"
            ) : (
              "Video plan"
            )}
          </h1>
          {!done && !creating ? <p className="text-subheadline text-muted">Edit the plan before anything is recorded.</p> : null}
        </div>
        <span className="tabular ml-auto flex items-center gap-sm rounded-pill border border-border bg-surface px-md py-2xs font-mono text-caption text-muted">
          {creating ? <span aria-hidden="true" className="live-pulse size-1.5 rounded-pill bg-text" /> : null}
          {creating && cr
            ? `Scene ${Math.min(project.scenes.length, cr.filming + 1)} of ${project.scenes.length} · ${Math.round(cr.pct * 100)}%`
            : `${formatTime(total)} · ${project.scenes.length} scenes`}
        </span>
        {done ? <DownloadButton size="regular" demoId={project.id} version={project.version} /> : null}
      </div>

      {cr ? (
        <div className="h-1 overflow-hidden rounded-pill bg-surface-sunken" role="progressbar" aria-label="Video progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cr.pct * 100)}>
          <div className="h-full origin-left rounded-pill bg-text transition-transform duration-100 ease-linear" style={{ transform: `scaleX(${cr.pct})` }} />
        </div>
      ) : null}

      {/* Preview */}
      <div className="min-h-0 flex-1 py-sm">
        {video ? (
          <VersionVideo src={video} format={version?.format ?? project.brief.format} final />
        ) : (
        <Preview
          scenes={project.scenes}
          views={views}
          productName={project.name}
          settings={project.settings}
          format={project.brief.format}
          targetFor={selected && selected.fx.focusMode === "manual" && project.tab === "scene" && !creating ? selected.id : null}
          picking={picking}
          onPick={(target) => {
            if (!selected) return;
            s.updateFx(project.id, selected.id, { focusMode: "manual", target }, `Scene ${selectedIndex + 1}: focus set to ${targetLabel(viewOf(project.analysis, selected.screen), target)}`);
            onPicked();
          }}
        />
        )}
      </div>
      </div>

      {/* Timeline */}
      <Timeline
        scenes={project.scenes}
        views={views}
        selectedId={project.selectedSceneId}
        mode={creating ? "creating" : "edit"}
        filmed={cr?.filmed ?? 0}
        onSelect={(i) => {
          s.selectScene(project.id, project.scenes[i].id);
          jump(i);
        }}
        onDelete={(id) => s.deleteScene(project.id, id)}
        onReimagine={(id) => reimagineScene(project.id, id)}
        onAdd={(at) => setAdding((a) => ({ open: true, at, key: a.key + 1 }))}
        onReorder={(next, from, to) => s.setScenes(project.id, next, `You moved scene ${from + 1} to position ${to + 1}`)}
      />
      <AddSceneDialog
        key={adding.key}
        project={project}
        open={adding.open}
        at={adding.at}
        onClose={() => setAdding((a) => ({ ...a, open: false }))}
        onAdded={(index) => {
          // Jump the preview to the new scene. Update the clock's length first,
          // or the seek is clamped to the old end.
          const scenes = useStore.getState().demos.find((x) => x.id === project.id)?.scenes ?? [];
          const pb = usePlayback.getState();
          pb.setTotal(totalDuration(scenes));
          pb.seek(sceneStart(scenes, index) + 0.001);
        }}
      />
      {selected && !creating ? (
        <p className="sr-only" aria-live="polite">
          Scene {selectedIndex + 1} selected, showing {viewOf(project.analysis, selected.screen)?.name ?? selected.screen}
        </p>
      ) : null}
    </div>
  );
}
