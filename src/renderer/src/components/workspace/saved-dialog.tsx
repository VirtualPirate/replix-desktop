import { Check, Folder, Star } from "@phosphor-icons/react/ssr";
import { useEffect, useState } from "react";
import { SIZES } from "@shared/options";
import type { Version } from "@shared/types";
import { api } from "@/lib/api";
import { useSaved } from "@/lib/orchestrator";
import { useStore } from "@/lib/store";
import { Thumb } from "@/components/projects/thumb";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { mb } from "./export-dialog";

// Video saved: opens after every export that wrote a file (Export… › HD, a 4K made earlier, and a new 4K when its
// export job ends): the file, Show in folder, and the ask for a star on GitHub. Nothing is remembered between
// exports; a save that ends while it's open replaces what it shows. Mounted once at app level (app-shell.tsx).

const REPO_URL = "https://github.com/VirtualPirate/replix-desktop";

export function SavedDialog() {
  const open = useSaved((s) => s.open);
  // Gone (the demo or the version was deleted meanwhile): nothing opens.
  const v = useStore((s) => s.demos.find((d) => d.id === open?.demoId)?.versions.find((x) => x.number === open?.version));
  if (!open || !v) return null;
  return <Saved v={v} path={open.path} fourK={open.fourK} />;
}

function Saved({ v, path, fourK }: { v: Version; path: string; fourK: boolean }) {
  const close = () => useSaved.setState({ open: null });
  /** The file's size, with the path it's for: a newer save shows the dimensions only until its own answers. */
  const [size, setSize] = useState<{ path: string; bytes: number } | null>(null);
  useEffect(() => {
    let live = true;
    // Failed, or no 4K file: the dimensions only.
    api.files.exportInfo({ video: v.video, html: v.html }).then((i) => {
      const bytes = fourK ? i.fourK?.bytes : i.hdBytes;
      if (live && bytes != null) setSize({ path, bytes });
    }, () => {});
    return () => {
      live = false;
    };
  }, [path, fourK, v.video, v.html]);
  const [w, h] = SIZES[v.options.format].map((n) => (fourK ? n * 2 : n));
  return (
    <Modal
      title="Video saved"
      icon={
        <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center rounded-pill bg-text text-bg">
          <Check weight="bold" className="size-3" />
        </span>
      }
      onClose={close}
      footer={
        <div className="flex justify-end gap-sm">
          <Button variant="ghost" className="mr-auto" icon={<Folder aria-hidden="true" className="size-3.5" />} onClick={() => void api.files.reveal(path)}>
            Show in folder
          </Button>
          <Button variant="secondary" onClick={close}>
            Done
          </Button>
          <Button
            data-autofocus
            icon={<Star aria-hidden="true" weight="fill" className="size-3.5" />}
            onClick={() => {
              window.open(REPO_URL);
              close();
            }}
          >
            Star on GitHub
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-md">
        <div className="flex items-center gap-md">
          <Thumb src={v.thumb} className="w-24 shrink-0 rounded-xs! border-(--rx-player-border)!" />
          <div className="min-w-0">
            <p className="text-subheadline font-medium text-text wrap-anywhere">{path.split(/[/\\]/).pop()}</p>
            <p className="font-mono text-caption text-subtle">
              {w}×{h}
              {size?.path === path ? ` · ${mb(size.bytes)}` : ""}
            </p>
          </div>
        </div>
        <div className="my-2xs h-px bg-border" />
        <div className="flex items-start gap-md">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-sm bg-gold/12 text-gold">
            <Star weight="fill" className="size-4.5" />
          </span>
          <div>
            <p className="mb-inset text-subheadline font-semibold text-text">Replix is open source</p>
            <p className="text-subheadline text-muted">If it saved you an afternoon, a star on GitHub helps other people find it.</p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
