import Link from "@/router/link";
import { useRouter } from "@/router/navigation";
import { useEffect, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react/ssr";
import { api } from "@/lib/api";
import { makeTeaser, saveText } from "@/lib/orchestrator";
import { useStore, videoFileName, type Workspace } from "@/lib/store";
import { formatTime, totalDuration } from "@/lib/storyboard";
import { RESOLUTION, fileBase, fileSize, formatBytes, toSrt, toTranscript } from "@/lib/exports";
import { useToast } from "@/lib/toast";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/components/ui/cn";
import { FlatPlayer } from "./flat-player";
import { useReadyUi, type ReadyDialog } from "./ready-ui";
import { DownloadButton } from "./video-actions";

// The canvas after a download: what you got, the video, and what to do next.

const ACTIONS: { dialog: ReadyDialog; title: string; line: string; orchid?: boolean }[] = [
  { dialog: "sizes", title: "Get other sizes", line: "9:16 for Reels, 1:1 for LinkedIn." },
  { dialog: "share", title: "Share a link", line: "Private until you choose to share.", orchid: true },
  { dialog: "watch", title: "Keep it up to date", line: "Update scenes when your code changes." },
];

/** The mp4's real size (a HEAD request to the local file), or null until known. */
function useFileBytes(path: string | undefined) {
  const [bytes, setBytes] = useState<{ path: string; n: number } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    fetch(api.files.url(path), { method: "HEAD" })
      .then((r) => {
        const n = Number(r.headers.get("content-length"));
        if (live && r.ok && n > 0) setBytes({ path, n });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [path]);
  return bytes && bytes.path === path ? bytes.n : null;
}

export function ReadyCanvas({ project }: { project: Workspace }) {
  const router = useRouter();
  const s = useStore.getState();
  const show = useReadyUi((u) => u.show);
  const toast = useToast((t) => t.show);
  const [more, setMore] = useState(false);
  const version = project.versions.find((v) => v.number === project.version);
  const scenes = version?.scenes ?? project.scenes;
  const seconds = version?.duration ?? totalDuration(scenes);
  const bytes = useFileBytes(version?.video);
  const base = fileBase(project.name, project.demoName, project.version);
  const fileName = videoFileName(project.name, project.demoName, project.version);
  const pending = !!project.watch?.pending;

  const saved = (what: string) => (ok: boolean) => ok && toast(`${what} saved`);
  const thumb = version?.thumb;
  const extras: { label: string; run: () => void; disabled?: boolean }[] = [
    {
      label: "Thumbnail",
      disabled: !thumb,
      run: () => thumb && void api.files.save({ defaultName: `${base}${thumb.match(/\.\w+$/)?.[0] ?? ".jpg"}`, from: thumb }).then((p) => saved("Thumbnail")(!!p), () => toast("Couldn’t save the thumbnail")),
    },
    { label: "Subtitles (.srt)", run: () => void saveText(`${base}.srt`, toSrt(scenes)).then(saved("Subtitles")) },
    { label: "Transcript", run: () => void saveText(`${base}.txt`, toTranscript(scenes)).then(saved("Transcript")) },
    { label: "15s teaser", run: () => makeTeaser(project.id) },
  ];

  return (
    <div data-ready className="flex min-h-0 min-w-0 flex-1 justify-center overflow-y-auto px-2xl py-2xl [container-type:size]">
      <div className="flex w-[min(100%,calc((100cqh-var(--rx-ready-chrome))*16/9))] shrink-0 flex-col gap-md self-start">
        {/* Confirmation */}
        <div className="flex items-center justify-between gap-md rounded-sm border border-border bg-surface px-md py-sm">
          <div className="flex min-w-0 items-center gap-sm">
            <span aria-hidden="true" className="grid size-4.5 shrink-0 place-items-center rounded-pill bg-active text-on-active">
              <Check weight="bold" className="size-2.5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-subheadline font-medium text-text">Your demo is ready.</h1>
              <p className="tabular truncate font-mono text-caption text-muted">
                {fileName} · {formatTime(seconds)} · {RESOLUTION} · {bytes ? formatBytes(bytes) : fileSize(seconds)}
              </p>
            </div>
          </div>
          <DownloadButton
            size="regular"
            variant="secondary"
            icon={false}
            label="Download again"
            demoId={project.id}
            version={project.version}
          />
        </div>

        <FlatPlayer key={version?.video} src={version?.video} poster={version?.thumb} format={version?.format ?? project.brief.format} />

        {/* What to do next */}
        <ul className="grid grid-cols-3 gap-sm">
          {ACTIONS.map((a) => (
            <li key={a.dialog}>
              <button
                type="button"
                onClick={() => show(a.dialog)}
                className={cn(
                  "relative flex h-full w-full flex-col gap-2xs rounded-sm p-md text-left transition-[background-color,border-color] duration-(--rx-dur)",
                  a.orchid ? "bg-accent text-on-accent hover:bg-accent-hover" : "border border-border bg-surface hover:border-selected-border",
                )}
              >
                <span className={cn("text-subheadline font-medium", !a.orchid && "text-text")}>{a.title}</span>
                <span className={cn("text-footnote", a.orchid ? "opacity-85" : "text-muted")}>{a.line}</span>
                {a.dialog === "watch" && pending ? <span data-update-dot aria-hidden="true" className="absolute right-sm top-sm size-1.5 rounded-pill bg-text" /> : null}
              </button>
            </li>
          ))}
        </ul>

        <div>
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((m) => !m)}
            className="inline-flex items-center gap-2xs rounded-pill text-subheadline text-muted transition-colors duration-(--rx-dur) hover:text-text"
          >
            More
            <CaretDown aria-hidden="true" weight="bold" className={cn("size-3 transition-transform duration-(--rx-dur)", more && "rotate-180")} />
          </button>
          {more ? (
            <div className="mt-sm flex flex-wrap gap-xs">
              {extras.map((x) => (
                <Chip key={x.label} size="regular" disabled={x.disabled} className="disabled:pointer-events-none disabled:opacity-50" onClick={x.run}>
                  {x.label}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>

        <nav aria-label="Next steps" className="flex flex-wrap items-center gap-x-sm gap-y-2xs text-subheadline text-muted">
          <button type="button" onClick={() => s.showReady(project.id, false)} className="rounded-pill transition-colors duration-(--rx-dur) hover:text-text">
            Edit video
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => router.push(`/p/${project.projectId}/d/${s.createDemo(project.projectId)}`)} className="rounded-pill transition-colors duration-(--rx-dur) hover:text-text">
            Make another demo
          </button>
          <span aria-hidden="true">·</span>
          <Link href={`/p/${project.projectId}`} className="rounded-pill transition-colors duration-(--rx-dur) hover:text-text">
            Back to project
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/" className="rounded-pill transition-colors duration-(--rx-dur) hover:text-text">
            Back to home
          </Link>
        </nav>
      </div>
    </div>
  );
}
