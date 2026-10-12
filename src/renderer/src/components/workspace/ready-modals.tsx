import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "@phosphor-icons/react/ssr";
import { approveUpdate, downloadVersion, renderSize, setWatching, shareLink, startRefresh } from "@/lib/orchestrator";
import { useJobs, useSizeJob } from "@/lib/jobs";
import { useStore, type Workspace } from "@/lib/store";
import { sceneStart } from "@/lib/storyboard";
import { usePlayback } from "@/lib/playback";
import { useNow } from "@/lib/use-now";
import { useToast } from "@/lib/toast";
import { ViewThumb } from "@/components/views/view-thumb";
import { Button } from "@/components/ui/button";
import { SwitchButton } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/components/ui/cn";
import { useReadyUi } from "./ready-ui";

// The ready state's dialogs. Each one reads the version on screen.

/** A selectable row: checkbox or radio, selected = selected fill and border. */
function OptionRow({ role, checked, onClick, title, line, children }: { role: "checkbox" | "radio"; checked: boolean; onClick: () => void; title: string; line?: string; children?: ReactNode }) {
  return (
    <div className={cn("rounded-sm border transition-[background-color,border-color] duration-(--rx-dur)", checked ? "border-selected-border bg-selected-fill" : "border-border hover:border-border-strong")}>
      <button type="button" role={role} aria-checked={checked} onClick={onClick} className="flex w-full items-center gap-md rounded-sm px-md py-md text-left">
        <span aria-hidden="true" className={cn("grid size-4 shrink-0 place-items-center border", role === "radio" ? "rounded-pill" : "rounded-2xs", checked ? "border-text bg-text text-bg" : "border-border-strong")}>
          {checked ? role === "radio" ? <span className="size-1.5 rounded-pill bg-bg" /> : <Check weight="bold" className="size-2.5" /> : null}
        </span>
        <span className="min-w-0">
          <span className="block text-subheadline font-medium text-text">{title}</span>
          {line ? <span className="block text-footnote text-muted">{line}</span> : null}
        </span>
      </button>
      {children}
    </div>
  );
}

/* ---------------- Get other sizes ---------------- */

const SIZES = [
  { id: "9x16", title: "9:16", line: "Reels, Shorts, TikTok" },
  { id: "1x1", title: "1:1", line: "LinkedIn, Instagram feed" },
] as const;
type SizeId = (typeof SIZES)[number]["id"];

function SizesModal({ project, open, onClose }: { project: Workspace; open: boolean; onClose: () => void }) {
  const version = project.versions.find((v) => v.number === project.version);
  const [picked, setPicked] = useState<SizeId[]>([]);
  // Asked for, until its render job shows up; dropped if the job ends without a file.
  const [requested, setRequested] = useState<SizeId[]>([]);
  const jobs: Record<SizeId, ReturnType<typeof useSizeJob>> = {
    "9x16": useSizeJob(project.id, project.version, "9x16"),
    "1x1": useSizeJob(project.id, project.version, "1x1"),
  };
  const seen = useRef(new Set<SizeId>());
  useEffect(() => {
    for (const { id } of SIZES) {
      if (jobs[id]) seen.current.add(id);
      else if (seen.current.delete(id)) setRequested((r) => r.filter((x) => x !== id));
    }
  });
  const stateOf = (id: SizeId) => (version?.sizes?.[id] ? "ready" : jobs[id] || requested.includes(id) ? "creating" : undefined);
  const busy = SIZES.some((sz) => stateOf(sz.id) === "creating");
  const create = () => {
    if (!version) return;
    const ids = picked.filter((id) => !stateOf(id));
    setRequested((r) => [...r, ...ids]);
    for (const id of ids) renderSize(project.id, version.number, id);
  };
  return (
    <Modal
      open={open}
      title="Get other sizes"
      width="var(--rx-modal-sizes-w)"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <Button size="regular" disabled={!picked.some((id) => !stateOf(id)) || busy} onClick={create}>
            Create
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-sm pb-sm">
        {SIZES.map((sz) => {
          const st = stateOf(sz.id);
          const pct = Math.round((jobs[sz.id]?.pct ?? 0) * 100);
          return (
            <OptionRow
              key={sz.id}
              role="checkbox"
              checked={!!st || picked.includes(sz.id)}
              onClick={() => !st && setPicked((p) => (p.includes(sz.id) ? p.filter((x) => x !== sz.id) : [...p, sz.id]))}
              title={sz.title}
              line={sz.line}
            >
              {st ? (
                <div className="flex items-center gap-md px-md pb-md">
                  {st === "creating" ? (
                    <>
                      <span className="text-footnote text-muted">Creating…</span>
                      <span
                        className="h-0.5 flex-1 overflow-hidden rounded-pill bg-surface-sunken"
                        role="progressbar"
                        aria-label={`Creating ${sz.title}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                      >
                        <span className="block h-full rounded-pill bg-text transition-[width] duration-(--rx-dur-slow) ease-linear" style={{ width: `${pct}%` }} />
                      </span>
                    </>
                  ) : (
                    <Button variant="secondary" size="regular" onClick={() => version && void downloadVersion(project.id, version.number, sz.id)}>
                      Download
                    </Button>
                  )}
                </div>
              ) : null}
            </OptionRow>
          );
        })}
      </div>
    </Modal>
  );
}

/* ---------------- Share a link ---------------- */

function ShareModal({ project, open, onClose }: { project: Workspace; open: boolean; onClose: () => void }) {
  const s = useStore.getState();
  const show = useToast((t) => t.show);
  const version = project.versions.find((v) => v.number === project.version);
  const saved = version?.access ?? "private";
  const [choice, setChoice] = useState<"private" | "link">(saved);
  const [checked, setChecked] = useState(saved === "link");
  const [link, setLink] = useState("");
  // The link comes from the share server on this computer (started on first use).
  useEffect(() => {
    if (!open || link || !project.version) return;
    let live = true;
    shareLink(project.id, project.version).then(
      (l) => live && setLink(l),
      () => live && show("Couldn’t start sharing. Try again."),
    );
    return () => {
      live = false;
    };
  }, [open, link, project.id, project.version, show]);
  // Where Replix replaced or hid something while filming (`scene` is 1-based).
  const protectedItems = version?.protected ?? [];
  const setAccess = (a: "private" | "link") => project.version && s.setAccess(project.id, project.version, a);
  const review = (index: number) => {
    const scene = project.scenes[index];
    onClose();
    s.showReady(project.id, false);
    if (!scene) return;
    s.selectScene(project.id, scene.id);
    usePlayback.getState().seek(sceneStart(project.scenes, index) + 0.001);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      show("Link copied");
    } catch {
      show(`Copy this link: ${link}`);
    }
  };
  return (
    <Modal
      open={open}
      title="Share a link"
      width="var(--rx-modal-share-w)"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <Button size="regular" disabled={!link || (choice === "link" && !checked)} onClick={copy}>
            Copy link
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-xl pb-sm">
        <section>
          <h3 className="mb-sm text-footnote font-semibold text-text">Before you share</h3>
          <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
            {protectedItems.length ? (
              protectedItems.map((it, i) => (
                <li key={i} className="flex items-center justify-between gap-md px-md py-md text-subheadline text-text">
                  {it.text}
                  <button type="button" onClick={() => review(it.scene - 1)} className="rounded-pill text-subheadline text-muted transition-colors duration-(--rx-dur) hover:text-text">
                    Review
                  </button>
                </li>
              ))
            ) : (
              <li className="px-md py-md text-subheadline text-text">Replix didn&rsquo;t find anything private</li>
            )}
          </ul>
        </section>
        <section>
          <h3 id="share-who" className="mb-sm text-footnote font-semibold text-text">
            Who can watch
          </h3>
          <div role="radiogroup" aria-labelledby="share-who" className="flex flex-col gap-sm">
            <OptionRow
              role="radio"
              checked={choice === "private"}
              title="Only you"
              onClick={() => {
                setChoice("private");
                setChecked(false);
                setAccess("private");
              }}
            />
            <OptionRow role="radio" checked={choice === "link"} title="Anyone with the link" onClick={() => setChoice("link")}>
              {choice === "link" ? (
                <div className="px-md pb-md">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => {
                      setChecked(!checked);
                      setAccess(checked ? "private" : "link");
                    }}
                    className="flex items-center gap-sm rounded-xs text-left text-subheadline text-text"
                  >
                    <span aria-hidden="true" className={cn("grid size-4 shrink-0 place-items-center rounded-2xs border", checked ? "border-text bg-text text-bg" : "border-border-strong")}>
                      {checked ? <Check weight="bold" className="size-2.5" /> : null}
                    </span>
                    I&apos;ve checked this video for private information.
                  </button>
                </div>
              ) : null}
            </OptionRow>
          </div>
        </section>
        <div>
          <Input readOnly aria-label="Share link" value={link} placeholder="Getting your link…" className="font-mono" onFocus={(e) => e.currentTarget.select()} />
          <p className="mt-xs text-footnote text-muted">Opens on devices on your network while Replix is open.</p>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Keep it up to date ---------------- */

/** "Checked just now", "Checked 2 min ago", "Checked 3 hr ago", then the date. */
function checkedAgo(at: number | null | undefined, now: number) {
  if (!at) return "Checking…";
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return "Checked just now";
  if (min < 60) return `Checked ${min} min ago`;
  if (min < 24 * 60) return `Checked ${Math.floor(min / 60)} hr ago`;
  return `Checked ${new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

function WatchModal({ project, open, onClose }: { project: Workspace; open: boolean; onClose: () => void }) {
  // Desktop watches the local project folder, so there's no branch to pick.
  const folder = project.code.path ? project.code.value : null;
  const watch = project.watch ?? { on: false, checkedAt: null };
  // Re-renders every 30s so the relative time stays true.
  useNow(open && watch.on, 30_000);
  return (
    <Modal open={open} title="Keep it up to date" width="var(--rx-modal-share-w)" onClose={onClose}>
      <div className="flex flex-col gap-lg pb-md">
        <p className="text-subheadline text-muted">Replix watches your code. When a change affects a scene, you get an update to review. Nothing changes until you approve it.</p>
        {folder ? (
          <div className="flex flex-col gap-md">
            <div className="flex items-center justify-between gap-lg">
              <label htmlFor="watch-toggle" className="text-subheadline font-medium text-text">
                Watch for changes
              </label>
              <SwitchButton id="watch-toggle" checked={watch.on} onChange={(on) => setWatching(project.id, on)} />
            </div>
            {watch.on ? (
              <p className="font-mono text-caption text-muted" aria-live="polite">
                Watching {folder} · {checkedAgo(watch.checkedAt, Date.now())}
              </p>
            ) : null}
            {"pending" in watch && watch.pending ? (
              <div className="flex items-center justify-between gap-md rounded-sm border border-border px-md py-md text-subheadline text-text">
                Scene {(watch.sceneIndex ?? 0) + 1} changed in your code.
                <button type="button" onClick={() => useReadyUi.getState().show("review")} className="rounded-pill text-subheadline text-muted transition-colors duration-(--rx-dur) hover:text-text">
                  Review
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-subheadline text-text">Start a project from a folder so Replix can see changes.</p>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- Review update ---------------- */

function ReviewModal({ project, open, onClose }: { project: Workspace; open: boolean; onClose: () => void }) {
  const w = project.watch;
  const version = project.versions.find((v) => v.number === project.version);
  const viewId = w?.viewId ?? version?.scenes[w?.sceneIndex ?? -1]?.screen;
  const current = project.analysis?.views.find((v) => v.id === viewId)?.image;
  // The re-transcribed view; a shimmer while the refresh job works on it.
  const updated = w?.updatedImage;
  const refreshing = useJobs((s) => Object.values(s.jobs).some((j) => j.projectId === project.projectId && j.kind === "refresh"));
  return (
    <Modal
      open={open}
      title="What changed since last time"
      width="var(--rx-modal-review-w)"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-sm">
          <Button size="regular" variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button
            size="regular"
            disabled={!updated}
            onClick={() => {
              approveUpdate(project.id);
              onClose();
            }}
          >
            Approve
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-md pb-sm">
        <figure>
          <figcaption className="mb-xs text-footnote text-muted">Current</figcaption>
          <ViewThumb src={current} />
        </figure>
        <figure>
          <figcaption className="mb-xs text-footnote text-muted">Updated</figcaption>
          <div className="relative">
            <ViewThumb src={updated} />
            {updated ? null : refreshing ? (
              <p className="absolute inset-0 grid place-items-center text-footnote text-muted">Updating…</p>
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-sm p-md text-center">
                <p className="text-footnote text-muted">Replix couldn't update this screen.</p>
                <Button size="regular" variant="secondary" onClick={() => startRefresh(project.id)}>
                  Try again
                </Button>
              </div>
            )}
          </div>
        </figure>
      </div>
    </Modal>
  );
}

export function ReadyModals({ project }: { project: Workspace }) {
  const open = useReadyUi((u) => u.open);
  const close = useReadyUi((u) => u.close);
  // A new version starts the per-version dialogs fresh.
  const key = `${project.version}`;
  return (
    <>
      <SizesModal key={`sizes-${key}`} project={project} open={open === "sizes"} onClose={close} />
      <ShareModal key={`share-${key}`} project={project} open={open === "share"} onClose={close} />
      <WatchModal project={project} open={open === "watch"} onClose={close} />
      <ReviewModal project={project} open={open === "review"} onClose={close} />
    </>
  );
}
