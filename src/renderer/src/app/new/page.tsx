import { useEffect, useRef, useState } from "react";
import { FolderSimple } from "@phosphor-icons/react/ssr";
import type { FolderInfo } from "@shared/ipc";
import { navigate } from "@/router/navigation";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { PageHeader } from "@/components/app/page-state";

// Desktop: code comes from a local folder (the native picker); the agent (Claude Code
// or Codex) reads it in place. The project opens on its first demo.

export default function NewProject() {
  const createProject = useStore((s) => s.createProject);
  const [folder, setFolder] = useState<FolderInfo | null>(null);
  // The button that was pressed is replaced: focus goes to the next step's button once it's rendered (and enabled).
  const next = useRef<string | null>(null);
  const pick = (f: FolderInfo | null) => {
    next.current = f ? "start-demo" : "choose-folder";
    setFolder(f);
  };
  useEffect(() => {
    if (next.current) document.getElementById(next.current)?.focus();
    next.current = null;
  }, [folder]);

  const choose = () =>
    void api.files.pickFolder().then(
      (f) => f && pick(f),
      () => useToast.getState().show("Couldn’t open that folder."),
    );
  const start = () => {
    if (!folder) return;
    const { projectId, demoId } = createProject(folder);
    navigate(`/p/${projectId}/d/${demoId}`);
  };

  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <PageHeader title="Choose your project folder" description="Claude Code or Codex reads the screens your video shows, on this computer. It never changes your code." />

      <div
        className={cn(
          "mt-3xl flex h-64 w-full flex-col items-center justify-center gap-md rounded-xl border-2 border-dashed bg-surface px-2xl text-center",
          folder ? "border-selected-border" : "border-border-strong",
        )}
      >
        <span className={cn("grid size-14 place-items-center rounded-pill", folder ? "bg-active text-on-active" : "bg-surface-sunken text-text")}>
          <FolderSimple aria-hidden="true" weight="duotone" className="size-7" />
        </span>
        {folder ? (
          <div aria-live="polite" className="flex flex-col items-center gap-sm">
            <p className="text-title3 font-semibold text-text" title={folder.path}>
              {folder.name}
            </p>
            <button type="button" onClick={() => pick(null)} className="rounded-pill px-sm text-subheadline font-medium text-muted hover:text-danger">
              Remove
            </button>
          </div>
        ) : (
          <Button id="choose-folder" variant="secondary" icon={<FolderSimple aria-hidden="true" weight="bold" className="size-4" />} onClick={choose}>
            Choose folder
          </Button>
        )}
      </div>

      <div className="mt-3xl flex items-center justify-end gap-md border-t border-border pt-2xl">
        {!folder ? <p className="mr-auto text-subheadline text-subtle">Choose a folder to continue.</p> : null}
        <Button id="start-demo" variant="cta" size="large" disabled={!folder} onClick={start}>
          Start my demo
        </Button>
      </div>
    </div>
  );
}
