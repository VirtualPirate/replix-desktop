import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, DotsThree, Gauge, MagicWand, Pause, Play, Plus, Trash } from "@phosphor-icons/react/ssr";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { formatTime, sceneAt, sceneStart, totalDuration } from "@/lib/storyboard";
import type { ProductView, Scene } from "@shared/types";
import { usePlayback } from "@/lib/playback";
import { ViewThumb } from "@/components/views/view-thumb";
import { Button, IconButton } from "@/components/ui/button";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/components/ui/cn";

// Editor timeline docked along the bottom of the canvas: transport (play,
// time), ruler, scene cards sized by duration, an optional speed row and a
// draggable playhead. Scrolls sideways inside itself if scenes get tight.
// Space plays or pauses; Left/Right jump a second.

type Mode = "edit" | "creating";
const MIN_CLIP_PX = 96;

function Playhead({ total, onScrub }: { total: number; onScrub: (e: RPointerEvent<HTMLElement>) => void }) {
  const time = usePlayback((s) => s.time);
  const left = total ? (time / total) * 100 : 0;
  return (
    <div className="pointer-events-none absolute inset-y-0 z-20 w-0" style={{ left: `${left}%` }}>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Playhead"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${formatTime(time)} of ${formatTime(total)}`}
        onPointerDown={onScrub}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          usePlayback.getState().seek(time + (e.key === "ArrowRight" ? 1 : -1));
        }}
        className="group pointer-events-auto absolute inset-y-0 -left-sm w-4 cursor-ew-resize touch-none focus-visible:outline-none"
      >
        <span className="absolute left-1/2 top-0 size-3 -translate-x-1/2 rounded-pill bg-text shadow-md transition-transform duration-(--rx-dur) group-hover:scale-125 group-focus-visible:ring-2 group-focus-visible:ring-selected-border" />
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-text" />
      </div>
    </div>
  );
}

/** Play/pause and the running time. Its own component so only it re-renders every frame. */
function Transport({ total }: { total: number }) {
  const time = usePlayback((s) => s.time);
  const playing = usePlayback((s) => s.playing);
  return (
    <>
      <IconButton label={playing ? "Pause" : "Play"} size="regular" variant="secondary" data-cmd="play" onClick={() => usePlayback.getState().toggle()}>
        {playing ? <Pause aria-hidden="true" weight="fill" className="size-3.5" /> : <Play aria-hidden="true" weight="fill" className="size-3.5" />}
      </IconButton>
      <span className="tabular font-mono text-footnote text-text" aria-label={`${formatTime(time)} of ${formatTime(total)}`}>
        {formatTime(time)} / {formatTime(total)}
      </span>
    </>
  );
}

/** Keys that belong to whatever is focused, not to the timeline. */
function ownsKey(el: Element | null, key: string) {
  if (!el || el === document.body) return false;
  if (el.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return true;
  if (key === " ") return !!el.closest("button, a, [role=button], [role=tab], [role=radio], [role=switch], [role=menuitem], [role=slider]");
  return !!el.closest("[role=radiogroup], [role=tablist], [role=slider], [role=separator], [role=menu]");
}

function Progress({ scenes, index }: { scenes: Scene[]; index: number }) {
  const time = usePlayback((s) => s.time);
  const at = sceneAt(scenes, time);
  if (at.index !== index) return null;
  return (
    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-surface-sunken" aria-hidden="true">
      <span className="block h-full bg-text" style={{ width: `${(at.local / scenes[index].duration) * 100}%` }} />
    </span>
  );
}

function Clip({
  scene,
  image,
  index,
  scenes,
  selected,
  mode,
  done,
  busy,
  canDelete,
  onSelect,
  onDelete,
  onReimagine,
  onAddAfter,
}: {
  scene: Scene;
  image: string | undefined;
  index: number;
  scenes: Scene[];
  selected: boolean;
  mode: Mode;
  done: boolean;
  busy: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onReimagine: () => void;
  onAddAfter: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: scene.id, disabled: mode !== "edit" });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, flexGrow: scene.duration, flexBasis: 0 }}
      className={cn("group relative min-w-0", isDragging && "z-30")}
    >
      <div
        {...attributes}
        {...(mode === "edit" ? listeners : {})}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={`Scene ${index + 1}: ${scene.title}, ${scene.duration} seconds${done ? ", filmed" : ""}`}
        onClick={mode === "edit" ? onSelect : undefined}
        onKeyDown={(e) => {
          if (mode === "edit" && e.key === "Enter") onSelect();
          listeners?.onKeyDown?.(e);
        }}
        className={cn(
          "relative flex h-full cursor-pointer flex-col overflow-hidden rounded-sm border transition-[border-color,background-color,opacity] duration-(--rx-dur) ease-rx",
          selected ? "border-selected-border bg-selected-fill" : "border-border bg-surface-muted hover:border-border-strong",
          isDragging && "shadow-lg",
          mode === "creating" && !done && "opacity-50",
          busy && "animate-pulse",
          mode !== "edit" && "cursor-default",
        )}
      >
        <div className="relative h-14 overflow-hidden border-b border-border">
          <ViewThumb src={image} className="rounded-none border-0" />
          <span className="tabular absolute left-2xs top-2xs rounded-pill bg-scrim px-xs font-mono text-caption text-text">{index + 1}</span>
          {done ? (
            <span className="absolute right-2xs top-2xs grid size-5 place-items-center rounded-pill bg-active text-on-active shadow-sm">
              <Check aria-hidden="true" weight="bold" className="size-3" />
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 items-baseline gap-sm px-sm py-xs">
          <span className="min-w-0 flex-1 truncate text-footnote font-medium text-text">{scene.title}</span>
          <span className="tabular shrink-0 font-mono text-caption text-muted">{formatTime(scene.duration)}</span>
        </div>
        <Progress scenes={scenes} index={index} />
      </div>
      {mode === "edit" ? (
        <div className="absolute right-2xs top-2xs z-20 opacity-0 transition-opacity duration-(--rx-dur) group-focus-within:opacity-100 group-hover:opacity-100">
          <Menu
            floating
            label={`Scene ${index + 1} options`}
            triggerClassName="grid size-(--rx-control-md) pointer-coarse:size-(--rx-touch-target) place-items-center border border-border bg-surface text-text shadow-md hover:bg-surface-muted"
            trigger={<DotsThree aria-hidden="true" weight="bold" className="size-4" />}
            items={[
              { label: "Add scene after", icon: <Plus aria-hidden="true" weight="bold" className="size-4 text-muted" />, onSelect: onAddAfter },
              ...(busy ? [] : [{ label: "Ask AI for another idea", icon: <MagicWand aria-hidden="true" weight="bold" className="size-4 text-muted" />, onSelect: onReimagine }]),
              ...(canDelete ? [{ label: "Delete scene", danger: true, icon: <Trash aria-hidden="true" weight="bold" className="size-4" />, onSelect: onDelete }] : []),
            ]}
          />
        </div>
      ) : null}
    </li>
  );
}

export function Timeline({
  scenes,
  views = [],
  selectedId,
  mode = "edit",
  filmed = 0,
  onSelect,
  onDelete,
  onReimagine,
  onAdd,
  onReorder,
}: {
  scenes: Scene[];
  /** analysis.views, for the scene thumbnails. */
  views?: ProductView[];
  selectedId: string | null;
  mode?: Mode;
  filmed?: number;
  onSelect: (index: number) => void;
  onDelete: (id: string) => void;
  onReimagine: (id: string) => Promise<void> | void;
  /** Opens "Add a scene" with the position set to this insert index. */
  onAdd: (at: number) => void;
  onReorder: (next: Scene[], from: number, to: number) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(0);
  const total = totalDuration(scenes);
  const step = total > 60 ? 10 : 5;
  const ticks = Array.from({ length: Math.floor(total) + 1 }, (_, i) => i);
  const speeds = scenes.some((s) => (s.fx.speed ?? 1) !== 1);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setViewW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wide enough that the shortest scene still gets a readable card.
  const shortest = Math.min(...scenes.map((s) => s.duration));
  const innerW = Math.max(viewW, total * (MIN_CLIP_PX / Math.max(1, shortest)));

  // Click the ruler to jump; drag the ruler or the playhead to scrub.
  const scrub = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const pb = usePlayback.getState();
    const resume = pb.playing;
    pb.pause();
    const seekTo = (x: number) => {
      const r = area.current?.getBoundingClientRect();
      if (r) usePlayback.getState().seek(((x - r.left) / r.width) * total);
    };
    seekTo(e.clientX);
    const move = (ev: PointerEvent) => seekTo(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      if (resume) usePlayback.getState().play();
    };
    document.body.style.cursor = "ew-resize";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (e.key !== " " && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (ownsKey(document.activeElement, e.key)) return;
      e.preventDefault();
      const pb = usePlayback.getState();
      if (e.key === " ") pb.toggle();
      else pb.seek(pb.time + (e.key === "ArrowRight" ? 1 : -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = scenes.findIndex((s) => s.id === active.id);
    const to = scenes.findIndex((s) => s.id === over.id);
    onReorder(arrayMove(scenes, from, to), from, to);
  };

  return (
    <section aria-label="Timeline" className="shrink-0 border-t border-border bg-surface">
      <div className="flex h-11 items-center gap-md px-lg">
        <Transport total={total} />
        <span aria-hidden="true" className="h-4 w-px bg-border" />
        <span className="tabular font-mono text-caption text-muted">
          {scenes.length} scenes · {formatTime(total)}
        </span>
        {mode === "edit" ? (
          <Button variant="ghost" className="ml-auto" data-cmd="add-scene" icon={<Plus aria-hidden="true" weight="bold" className="size-3.5" />} onClick={() => onAdd(scenes.length)}>
            Add scene
          </Button>
        ) : null}
      </div>

      <div ref={viewport} className="overflow-x-auto px-lg pb-md">
        <div ref={area} className="relative" style={{ width: innerW || undefined, minWidth: "100%" }}>
          {/* Ruler (click to seek) */}
          <div className="relative h-5 cursor-pointer touch-none select-none" onPointerDown={scrub} aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} className={cn("absolute bottom-0 w-px", t % step === 0 ? "h-2 bg-border-strong" : "h-1 bg-border")} style={{ left: `${(t / total) * 100}%` }} />
            ))}
            {ticks
              .filter((t) => t % step === 0 && t < total)
              .map((t) => (
                <span key={`l${t}`} className={cn("tabular absolute top-0 font-mono text-footnote text-subtle", t > 0 && "-translate-x-1/2")} style={{ left: `${(t / total) * 100}%` }}>
                  {formatTime(t)}
                </span>
              ))}
          </div>

          {/* Scenes */}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={scenes.map((s) => s.id)} strategy={horizontalListSortingStrategy}>
              <ol aria-label="Scenes" className="mt-xs flex h-24 gap-2xs">
                {scenes.map((scene, i) => (
                  <Clip
                    key={scene.id}
                    scene={scene}
                    image={views.find((v) => v.id === scene.screen)?.image}
                    index={i}
                    scenes={scenes}
                    selected={mode === "edit" && selectedId === scene.id}
                    mode={mode}
                    done={mode === "creating" && i < filmed}
                    busy={busy === scene.id}
                    canDelete={scenes.length > 1}
                    onSelect={() => onSelect(i)}
                    onDelete={() => onDelete(scene.id)}
                    onAddAfter={() => onAdd(i + 1)}
                    onReimagine={async () => {
                      setBusy(scene.id);
                      await onReimagine(scene.id);
                      setBusy(null);
                    }}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>

          {/* Speed: only shown when a scene isn't at 1x */}
          {speeds ? (
            <div className="relative mt-2xs h-7 rounded-sm bg-surface-muted" aria-label="Speed changes">
              {scenes.map((scene, i) => {
                const sp = scene.fx.speed ?? 1;
                if (sp === 1) return null;
                const left = (sceneStart(scenes, i) / total) * 100;
                const width = (scene.duration / total) * 100;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    disabled={mode !== "edit"}
                    onClick={() => onSelect(i)}
                    title={`Scene ${i + 1} plays at ${sp}x`}
                    className="absolute inset-y-inset flex min-w-0 items-center justify-center gap-2xs overflow-hidden rounded-xs border border-selected-border bg-selected-fill px-xs text-footnote font-semibold text-text transition-[background-color] duration-(--rx-dur) hover:bg-surface-sunken disabled:cursor-default"
                    style={{ left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)` }}
                  >
                    <Gauge aria-hidden="true" weight="bold" className="size-3.5 shrink-0" />
                    <span className="tabular font-mono">{sp}x</span>
                  </button>
                );
              })}
            </div>
          ) : null}

          <Playhead total={total} onScrub={scrub} />
        </div>
      </div>
    </section>
  );
}
