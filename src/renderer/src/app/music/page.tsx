import { useId, useState } from "react";
import { CircleNotch, DotsThree, Play, Plus, Stop, UploadSimple, WarningCircle, X } from "@phosphor-icons/react/ssr";
import { TRACKS } from "@shared/options";
import type { UserTrack } from "@shared/types";
import { api } from "@/lib/api";
import { isApple } from "@/lib/commands";
import { focusMain, lost } from "@/lib/focus";
import { CLIP, hasFiles, pickMusic, useSample } from "@/lib/music";
import { defaultMusic, formatTime, useStore } from "@/lib/store";
import { Button, IconButton } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { Modal } from "@/components/ui/modal";
import { MusicSearch, PlayButton } from "@/components/workspace/tools-panel";

// Library › Music: the user's own tracks (add, preview, rename, remove, make default) and the Replix library's,
// which preview and can be the default but pick nothing (a page can't know which demo you mean). One sound at a time
// across the page. Files dropped anywhere on it are added to Yours.

const LIBRARY = TRACKS.filter((t) => t.id !== "off");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const stem = (file: string) => file.replace(/\.[^.]+$/, "");
/** "Oct 14", with the year when it isn't this year. */
const addedOn = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(ms).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });

const Default = () => <span className="ml-2xs inline-flex h-4.5 shrink-0 items-center rounded-pill border border-border-strong px-xs text-caption font-normal text-muted">Default</span>;
const MORE = "grid size-(--rx-control-md) place-items-center text-muted transition-colors duration-(--rx-dur) hover:bg-surface-muted hover:text-text";
const More = () => <DotsThree aria-hidden="true" weight="bold" className="size-4" />;

function Heading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <h2 id={id} className="flex items-center gap-sm text-headline">
      {title} <span className="text-subheadline font-normal text-subtle">{count}</span>
    </h2>
  );
}

const TH = "whitespace-nowrap border-b border-border px-md pb-sm text-left text-caption font-semibold text-subtle";
const TD = "h-11 whitespace-nowrap border-b border-border px-md";

export default function MusicPage() {
  const tracks = useStore((s) => s.tracks);
  const imports = useStore((s) => s.imports);
  const demos = useStore((s) => s.demos);
  const def = useStore(defaultMusic);
  const { addMusic, dismissImport, renameMusic, removeMusic, setDefaultMusic } = useStore.getState();
  const s = useSample();
  const formId = useId();
  const [query, setQuery] = useState("");
  /** Files being dragged over the page. */
  const [drag, setDrag] = useState(0);
  const [dialog, setDialog] = useState<{ kind: "rename" | "remove"; track: UserTrack } | null>(null);
  const [draft, setDraft] = useState("");
  const close = () => setDialog(null);

  const listed = tracks.filter((t) => !t.removed);
  const q = query.trim().toLowerCase();
  const shown = listed.filter((t) => !q || t.name.toLowerCase().includes(q));
  const adding = imports.filter((i) => !i.error);
  const failed = imports.filter((i) => i.error);
  const empty = !listed.length && !adding.length;
  /** Demos (archived projects' too) whose options pick the track. */
  const usedBy = (id: string) => demos.filter((d) => d.options.music === id).length;

  return (
    <div
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDrag([...e.dataTransfer.items].filter((i) => i.kind === "file").length);
      }}
      // Leaving for a child isn't leaving the page.
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDrag(0)}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDrag(0);
        void addMusic([...e.dataTransfer.files]);
      }}
      className="mx-auto flex max-w-(--rx-content-w) flex-col gap-3xl p-lg"
    >
      <div>
        <h1 className="text-title1">Music</h1>
        <p className="mt-2xs max-w-[64ch] text-subheadline text-muted">Tracks you can put under any demo. Your files are copied into Replix and levelled to match the voice.</p>
      </div>

      <section aria-labelledby="yours-title" className="relative">
        <div className="mb-md flex items-center justify-between gap-md">
          <Heading id="yours-title" title="Yours" count={listed.length} />
          {empty ? null : <MusicSearch value={query} onChange={setQuery} className="w-55" />}
        </div>
        <div className="flex flex-col gap-lg">
          {failed.map((i) => (
            <div key={i.key} role="alert" className="flex items-start gap-sm rounded-sm border border-danger/30 bg-danger/10 px-md py-sm text-subheadline">
              <WarningCircle aria-hidden="true" weight="bold" className="mt-inset size-3 shrink-0 text-danger" />
              <span className="min-w-0 flex-1">
                <b>{i.name}</b> wasn't added. {i.error}
              </span>
              <IconButton label="Dismiss" onClick={() => dismissImport(i.key)}>
                <X aria-hidden="true" weight="bold" className="size-3" />
              </IconButton>
            </div>
          ))}
          {empty ? (
            <div className="grid justify-items-center gap-sm rounded-md border border-dashed border-border-strong px-lg py-4xl text-center">
              <UploadSimple aria-hidden="true" weight="bold" className="size-5 text-subtle" />
              <p className="text-headline">Add your own music</p>
              <p className="max-w-[46ch] text-subheadline text-muted">A brand theme or a licensed track. Drop audio files here or add them, and every demo can use them.</p>
              <Button size="large" icon={<Plus aria-hidden="true" weight="bold" className="size-3.5" />} onClick={pickMusic}>
                Add music
              </Button>
              <p className="text-caption text-subtle">MP3, WAV, M4A, OGG or FLAC. Use music you have the rights to.</p>
            </div>
          ) : (
            <table className="w-full border-collapse text-subheadline">
              <thead>
                <tr>
                  <th className={cn(TH, "w-9")} />
                  <th className={TH}>Name</th>
                  <th className={TH}>Added</th>
                  <th className={TH}>Used by</th>
                  <th className={cn(TH, "text-right")}>Length</th>
                  <th className={cn(TH, "w-9")} />
                </tr>
              </thead>
              <tbody>
                {adding.map((i) => (
                  <tr key={i.key} aria-busy="true" className="text-muted">
                    <td className={TD}>
                      <span className="grid size-(--rx-control-md) place-items-center">
                        <CircleNotch aria-hidden="true" weight="bold" className="size-3 animate-spin" />
                      </span>
                    </td>
                    <td className={cn(TD, "w-[46%] max-w-0")}>
                      <span title={i.name} className="block truncate">
                        {stem(i.name)}
                      </span>
                    </td>
                    <td colSpan={3} className={TD}>
                      Adding… checking loudness
                    </td>
                    <td className={TD} />
                  </tr>
                ))}
                {shown.map((t) => {
                  const on = s.on("music", t.id);
                  const n = usedBy(t.id);
                  return (
                    <tr key={t.id} className="transition-colors duration-(--rx-dur-fast) hover:bg-surface-muted/60">
                      <td className={TD}>
                        <PlayButton name={t.name} on={on} onClick={() => s.toggle("music", t.id)} />
                      </td>
                      <td className={cn(TD, "w-[46%] max-w-0")}>
                        <div className="flex min-w-0 items-center gap-sm">
                          <span title={t.name} className="truncate">
                            {t.name}
                          </span>
                          {t.duration < 10 ? <span className="text-caption text-subtle">loops</span> : null}
                          {def === t.id ? <Default /> : null}
                        </div>
                      </td>
                      <td className={cn(TD, "text-muted")}>{addedOn(t.addedAt)}</td>
                      <td className={cn(TD, "text-muted")}>{n ? plural(n, "demo") : "–"}</td>
                      <td className={cn(TD, "tabular text-right font-mono text-muted")}>{formatTime(t.duration)}</td>
                      <td className={TD}>
                        <Menu
                          label={`${t.name} options`}
                          trigger={<More />}
                          triggerClassName={MORE}
                          items={[
                            ...(def === t.id ? [] : [{ label: "Make default", onSelect: () => setDefaultMusic(t.id) }]),
                            { label: "Rename", onSelect: () => (setDraft(t.name), setDialog({ kind: "rename", track: t })) },
                            { label: isApple() ? "Show in Finder" : "Show in Folder", onSelect: () => void api.files.reveal(t.file) },
                            { label: "Remove…", danger: true, onSelect: () => setDialog({ kind: "remove", track: t }) },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        {drag ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-md border-[1.5px] border-dashed border-selected-border bg-surface/88 text-center text-subheadline text-muted">
            <div>
              <span className="mb-2xs block text-headline text-text">Drop to add to Yours</span>
              {plural(drag, "file")}
            </div>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="library-title">
        <div className="mb-md flex items-center justify-between gap-md">
          <Heading id="library-title" title="Replix library" count={LIBRARY.length} />
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(--spacing(55),1fr))] gap-md">
          {LIBRARY.map((t) => {
            const on = s.on("music", t.id);
            const span = Math.min(CLIP, t.duration ?? 0);
            return (
              <div key={t.id} className="grid grid-cols-[var(--rx-control-lg)_minmax(0,1fr)_auto_var(--rx-control-md)] items-center gap-x-sm gap-y-2xs rounded-sm border border-border bg-surface p-md transition-[border-color] duration-(--rx-dur) hover:border-border-strong">
                <button
                  type="button"
                  aria-label={on ? "Stop" : `Play ${t.label}`}
                  onClick={() => s.toggle("music", t.id)}
                  className={cn(
                    "row-span-2 grid size-(--rx-control-lg) place-items-center rounded-pill border border-transparent transition-[border-color] duration-(--rx-dur) hover:border-border-strong",
                    on ? "bg-active text-on-active" : "bg-surface-muted text-text",
                  )}
                >
                  {on ? <Stop aria-hidden="true" weight="fill" className="size-2.5" /> : <Play aria-hidden="true" weight="fill" className="size-2.5" />}
                </button>
                <span className="flex min-w-0 items-center text-subheadline font-medium">
                  <span className="truncate">{t.label}</span>
                  {def === t.id ? <Default /> : null}
                </span>
                <span className="tabular font-mono text-caption text-subtle">{formatTime(t.duration ?? 0)}</span>
                <span className="row-span-2">
                  {def === t.id ? null : <Menu label={`${t.label} options`} trigger={<More />} triggerClassName={MORE} items={[{ label: "Make default", onSelect: () => setDefaultMusic(t.id) }]} />}
                </span>
                <span className="col-start-2 col-end-4 text-caption text-subtle">
                  {t.mood} · {t.artist}
                </span>
                <span className="col-span-full mt-xs h-0.5 overflow-hidden rounded-pill bg-surface-sunken">
                  <span className="block h-full bg-text" style={{ width: on ? `${(Math.min(s.time.t, span) / span) * 100}%` : "0%" }} />
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {dialog?.kind === "rename" ? (
        <Modal
          title="Rename track"
          onClose={close}
          footer={
            <div className="flex justify-end gap-sm">
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" form={formId}>
                Rename
              </Button>
            </div>
          }
        >
          <form
            id={formId}
            className="pb-2xs"
            onSubmit={(e) => {
              e.preventDefault();
              void renameMusic(dialog.track.id, draft); // an empty name keeps the old one
              close();
            }}
          >
            <Input aria-label="Track name" autoComplete="off" data-autofocus value={draft} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()} />
          </form>
        </Modal>
      ) : null}
      {dialog?.kind === "remove" ? (
        <Modal
          title={`Remove “${dialog.track.name}”?`}
          onClose={close}
          describe
          footer={
            <div className="flex justify-end gap-sm">
              <Button variant="ghost" onClick={close} data-autofocus>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  close();
                  // Its row (and the menu that opened this) goes: focus the page.
                  void removeMusic(dialog.track.id).then(() => requestAnimationFrame(() => lost() && focusMain()));
                }}
              >
                Remove
              </Button>
            </div>
          }
        >
          <p className="pb-2xs text-subheadline text-muted">
            {(() => {
              const n = usedBy(dialog.track.id);
              return n
                ? `${plural(n, "demo")} ${n === 1 ? "uses" : "use"} it. They keep it: their videos and their next renders still play it. It just leaves your music.`
                : "Replix deletes its copy. Your original file isn't touched.";
            })()}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
