import { useRouter } from "@/router/navigation";
import { useState, type DragEvent } from "react";
import { FolderSimple, Globe } from "@phosphor-icons/react/ssr";
import type { FolderInfo } from "@shared/ipc";
import { api } from "@/lib/api";
import { startAnalysis } from "@/lib/orchestrator";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Field, Form, Input } from "@/components/ui/input";
import { cn } from "@/components/ui/cn";
import { PageHeader } from "@/components/app/page-state";

// Desktop: code comes from a local folder (native picker or drag and drop);
// Claude Code reads it in place. The app link is optional.

function validUrl(raw: string) {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return /\.[a-z]{2,}$/i.test(u.hostname) ? u.href.replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

export default function ShareCode() {
  const router = useRouter();
  const createProject = useStore((s) => s.createProject);

  const [folder, setFolder] = useState<FolderInfo | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [showAppUrl, setShowAppUrl] = useState(false);
  const [appUrl, setAppUrl] = useState("");
  const [starting, setStarting] = useState(false);

  const validApp = validUrl(appUrl);
  const badApp = !!appUrl.trim() && !validApp;
  const ready = !!folder && !badApp;

  const take = (info: FolderInfo | null) => {
    if (!info) return;
    setDropError(null);
    setFolder(info);
  };
  const choose = () => void api.files.pickFolder().then(take, () => setDropError("Couldn’t open that folder."));

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    // Only real files from the system have a path (a dragged link or text has none).
    const path = api.files.pathFor(file);
    const info = path ? await api.files.statFolder(path).catch(() => null) : null;
    if (info) take(info);
    else setDropError("Drop a folder.");
  };

  const start = () => {
    if (!folder || !ready) return;
    setStarting(true);
    // Named after the folder until Replix reads the product's real name.
    const { projectId, demoId } = createProject({
      appUrl: validApp ?? "",
      code: { source: "folder", value: folder.name, path: folder.path, fileCount: folder.fileCount },
      name: folder.name,
    });
    startAnalysis(demoId);
    router.push(`/p/${projectId}/d/${demoId}`);
  };

  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <PageHeader title="Choose your project folder" description="Claude Code reads your code on this computer to understand your product." />

      {/* Dropzone */}
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={onDrop}
        onClick={(e) => {
          // The whole empty dropzone opens the picker (the button is the keyboard path).
          if (!folder && !(e.target as HTMLElement).closest("button")) choose();
        }}
        className={cn(
          "mt-3xl flex h-(--rx-dropzone-h) w-full flex-col items-center justify-center gap-md rounded-xl border-2 border-dashed px-2xl text-center transition-[background-color,border-color] duration-(--rx-dur) ease-rx",
          dragging ? "border-selected-border bg-selected-fill" : folder ? "border-selected-border bg-surface" : "cursor-pointer border-border-strong bg-surface",
        )}
      >
        <span className={cn("grid size-14 place-items-center rounded-pill transition-colors duration-(--rx-dur)", folder || dragging ? "bg-active text-on-active" : "bg-surface-sunken text-text")}>
          <FolderSimple aria-hidden="true" weight="duotone" className="size-7" />
        </span>

        {folder ? (
          <div aria-live="polite" className="flex flex-col items-center gap-sm">
            <p className="text-title3 font-semibold text-text" title={folder.path}>
              {folder.name} · {folder.fileCount} {folder.fileCount === 1 ? "file" : "files"}
            </p>
            <button
              type="button"
              onClick={() => setFolder(null)}
              className="rounded-pill px-sm text-subheadline font-medium text-muted hover:text-danger"
            >
              Remove
            </button>
          </div>
        ) : (
          <>
            <p className="text-title3 font-semibold text-text">{dragging ? "Drop it to share" : "Drop your project folder here"}</p>
            <p className="text-subheadline text-subtle">or</p>
            <Button variant="secondary" icon={<FolderSimple aria-hidden="true" weight="bold" className="size-4" />} onClick={choose}>
              Choose folder
            </Button>
            {dropError ? (
              <p className="text-subheadline text-danger" role="alert">
                {dropError}
              </p>
            ) : null}
          </>
        )}
      </div>

      {/* App link */}
      <div className="mt-2xl">
        {showAppUrl ? (
          <Form>
            <Field label="Your app’s link" htmlFor="app-url" error={badApp ? "That doesn’t look like a web address. Try yourapp.com." : null}>
            <Input
              id="app-url"
              name="url"
              type="url"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="https://yourapp.com…"
              value={appUrl}
              onChange={(e) => setAppUrl(e.target.value)}
              leading={<Globe weight="bold" className="size-4" />}
              invalid={badApp}
              aria-describedby={badApp ? "app-url-error" : undefined}
            />
            </Field>
          </Form>
        ) : (
          <button type="button" onClick={() => setShowAppUrl(true)} className="rounded-pill px-2xs text-subheadline font-medium text-muted underline-offset-4 hover:text-text hover:underline">
            Already live? Add your app link
          </button>
        )}
      </div>

      <div className="mt-3xl flex items-center justify-end gap-md border-t border-border pt-2xl">
        {!folder ? <p className="mr-auto text-subheadline text-subtle">Choose a folder to continue.</p> : null}
        <Button variant="cta" size="large" disabled={!ready} loading={starting} loadingText="Starting…" onClick={start}>
          Start my demo
        </Button>
      </div>
    </div>
  );
}
