import { useRouter } from "@/router/navigation";
import { useRef, useState, type DragEvent } from "react";
import { FolderSimple, Globe } from "@phosphor-icons/react/ssr";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Field, Form, Input } from "@/components/ui/input";
import { cn } from "@/components/ui/cn";
import { PageHeader } from "@/components/app/page-state";

// Desktop: code comes from a local folder only (no ZIP or repositories).
type Upload = { name: string; files: number };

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

// Counts files in a dropped directory (browsers expose it as an entry tree).
async function countEntry(entry: FileSystemEntry): Promise<number> {
  if (entry.isFile) return 1;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  let total = 0;
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) break;
    for (const e of batch) total += await countEntry(e);
  }
  return total;
}

const directoryProps = { webkitdirectory: "", directory: "" } as Record<string, string>;

export default function ShareCode() {
  const router = useRouter();
  const createProject = useStore((s) => s.createProject);
  const folderInput = useRef<HTMLInputElement>(null);

  const [upload, setUpload] = useState<Upload | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [showAppUrl, setShowAppUrl] = useState(false);
  const [appUrl, setAppUrl] = useState("");
  const [starting, setStarting] = useState(false);

  const validApp = validUrl(appUrl);
  const ready = !!upload || !!validApp;

  const takeFolder = (files: FileList | null) => {
    if (!files?.length) return;
    setDropError(null);
    setUpload({ name: files[0].webkitRelativePath.split("/")[0] || "project", files: files.length });
  };

  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const item = e.dataTransfer.items?.[0];
    const entry = item?.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      setUpload({ name: entry.name, files: await countEntry(entry) });
      setDropError(null);
    } else if (e.dataTransfer.files.length) {
      setDropError("Drop a folder.");
    }
  };

  const start = () => {
    if (!ready) return;
    setStarting(true);
    const { projectId, demoId } = createProject({
      appUrl: validApp ?? "",
      code: upload ? { source: "folder", value: upload.name, fileCount: upload.files || undefined } : { source: null, value: "" },
      name: "Taskly",
    });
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
        className={cn(
          "mt-3xl flex h-(--rx-dropzone-h) w-full flex-col items-center justify-center gap-md rounded-xl border-2 border-dashed px-2xl text-center transition-[background-color,border-color] duration-(--rx-dur) ease-rx",
          dragging ? "border-selected-border bg-selected-fill" : upload ? "border-selected-border bg-surface" : "border-border-strong bg-surface",
        )}
      >
        <span className={cn("grid size-14 place-items-center rounded-pill transition-colors duration-(--rx-dur)", upload || dragging ? "bg-active text-on-active" : "bg-surface-sunken text-text")}>
          <FolderSimple aria-hidden="true" weight="duotone" className="size-7" />
        </span>

        {upload ? (
          <div aria-live="polite" className="flex flex-col items-center gap-sm">
            <p className="text-title3 font-semibold text-text">
              {upload.name} · {upload.files} files
            </p>
            <button
              type="button"
              onClick={() => {
                setUpload(null);
                if (folderInput.current) folderInput.current.value = "";
              }}
              className="rounded-pill px-sm text-subheadline font-medium text-muted hover:text-danger"
            >
              Remove
            </button>
          </div>
        ) : (
          <>
            <p className="text-title3 font-semibold text-text">{dragging ? "Drop it to share" : "Drop your project folder here"}</p>
            <p className="text-subheadline text-subtle">or</p>
            <Button variant="secondary" icon={<FolderSimple aria-hidden="true" weight="bold" className="size-4" />} onClick={() => folderInput.current?.click()}>
              Choose folder
            </Button>
            {dropError ? (
              <p className="text-subheadline text-danger" role="alert">
                {dropError}
              </p>
            ) : null}
          </>
        )}
        <input
          ref={folderInput}
          id="code-folder"
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose folder"
          {...directoryProps}
          onChange={(e) => takeFolder(e.target.files)}
        />
      </div>

      {/* App link */}
      <div className="mt-2xl">
        {showAppUrl ? (
          <Form>
            <Field label="Your app’s link" htmlFor="app-url" error={appUrl.trim() && !validApp ? "That doesn’t look like a web address. Try taskly.app." : null}>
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
              invalid={!!appUrl.trim() && !validApp}
              aria-describedby={appUrl.trim() && !validApp ? "app-url-error" : undefined}
            />
            </Field>
          </Form>
        ) : (
          <button type="button" onClick={() => setShowAppUrl(true)} className="rounded-pill px-2xs text-subheadline font-medium text-muted underline-offset-4 hover:text-text hover:underline">
            Already live? Paste your app link instead
          </button>
        )}
      </div>

      <div className="mt-3xl flex items-center justify-end gap-md border-t border-border pt-2xl">
        {!ready ? <p className="mr-auto text-subheadline text-subtle">Add a folder or link to continue.</p> : null}
        <Button variant="cta" size="large" disabled={!ready} loading={starting} loadingText="Starting…" onClick={start}>
          Start my demo
        </Button>
      </div>
    </div>
  );
}
