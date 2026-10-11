import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Check } from "@phosphor-icons/react/ssr";
import { updateSceneIndex, useStore, type Workspace } from "@/lib/store";
import { sceneStart } from "@/lib/storyboard";
import { fileBase, shareId } from "@/lib/exports";
import { usePlayback } from "@/lib/playback";
import { useToast } from "@/lib/toast";
import { TasklyThumb } from "@/components/taskly/screens";
import { Button, buttonClasses } from "@/components/ui/button";
import { SwitchButton } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/components/ui/cn";
import { useReadyUi } from "./ready-ui";
import { VIDEO_SRC } from "./video-actions";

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
const SIZE_MS = 2000;

function SizesModal({ project, open, onClose }: { project: Workspace; open: boolean; onClose: () => void }) {
  const [picked, setPicked] = useState<SizeId[]>([]);
  const [state, setState] = useState<Partial<Record<SizeId, "creating" | "ready">>>({});
  const base = fileBase(project.name, project.demoName, project.version);
  const busy = Object.values(state).includes("creating");
  const create = () => {
    const ids = picked.filter((id) => !state[id]);
    setState((st) => ({ ...st, ...Object.fromEntries(ids.map((id) => [id, "creating"])) }));
    window.setTimeout(() => setState((st) => ({ ...st, ...Object.fromEntries(ids.map((id) => [id, "ready"])) })), SIZE_MS);
  };
  return (
    <Modal
      open={open}
      title="Get other sizes"
      width="var(--rx-modal-sizes-w)"
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <Button size="regular" disabled={!picked.some((id) => !state[id]) || busy} onClick={create}>
            Create
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-sm pb-sm">
        {SIZES.map((sz) => {
          const st = state[sz.id];
          return (
            <OptionRow
              key={sz.id}
              role="checkbox"
              checked={picked.includes(sz.id)}
              onClick={() => !st && setPicked((p) => (p.includes(sz.id) ? p.filter((x) => x !== sz.id) : [...p, sz.id]))}
              title={sz.title}
              line={sz.line}
            >
              {st ? (
                <div className="flex items-center gap-md px-md pb-md">
                  {st === "creating" ? (
                    <>
                      <span className="text-footnote text-muted">Creating…</span>
                      <span className="h-0.5 flex-1 overflow-hidden rounded-pill bg-surface-sunken" role="progressbar" aria-label={`Creating ${sz.title}`}>
                        <motion.span className="block h-full rounded-pill bg-text" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: SIZE_MS / 1000, ease: "linear" }} />
                      </span>
                    </>
                  ) : (
                    <a
                      href={VIDEO_SRC}
                      download={`${base}-${sz.id}.mp4`}
                      className={buttonClasses("secondary", "regular")}
                    >
                      Download
                    </a>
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
  const link = `replix.app/s/${shareId(project.id, project.version ?? 0)}`;
  // Mock: where Replix blurred or hid something.
  const protectedItems = [
    { text: "2 email addresses were blurred", scene: 0 },
    { text: "1 API key was hidden", scene: Math.min(2, project.scenes.length - 1) },
  ];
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
          <Button size="regular" disabled={choice === "link" && !checked} onClick={copy}>
            Copy link
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-xl pb-sm">
        <section>
          <h3 className="mb-sm text-footnote font-semibold text-text">Before you share</h3>
          <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
            {protectedItems.map((it) => (
              <li key={it.text} className="flex items-center justify-between gap-md px-md py-md text-subheadline text-text">
                {it.text}
                <button type="button" onClick={() => review(it.scene)} className="rounded-pill text-subheadline text-muted transition-colors duration-(--rx-dur) hover:text-text">
                  Review
                </button>
              </li>
            ))}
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
        <Input readOnly aria-label="Share link" value={link} className="font-mono" onFocus={(e) => e.currentTarget.select()} />
      </div>
    </Modal>
  );
}

/* ---------------- Keep it up to date ---------------- */

function WatchModal({ project, open, onClose }: { project: Workspace; open: boolean; onClose: () => void }) {
  const s = useStore.getState();
  // Desktop watches the local project folder, so there's no branch to pick.
  const folder = project.code.source === "folder" ? project.code.value : null;
  const watch = project.watch ?? { on: false };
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
              <SwitchButton id="watch-toggle" checked={watch.on} onChange={(on) => s.setWatch(project.id, { on })} />
            </div>
            {watch.on ? (
              <p className="font-mono text-caption text-muted" aria-live="polite">
                Watching {folder} · Checked just now
              </p>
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
  const i = updateSceneIndex(project.scenes);
  const scene = project.scenes[i];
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
            onClick={() => {
              useStore.getState().approveUpdate(project.id);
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
          <TasklyThumb kind={scene?.screen ?? "board"} updated={scene?.updated} />
        </figure>
        <figure>
          <figcaption className="mb-xs text-footnote text-muted">Updated</figcaption>
          <TasklyThumb kind="board" updated />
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
