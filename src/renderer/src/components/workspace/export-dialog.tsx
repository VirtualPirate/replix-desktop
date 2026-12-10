import { useEffect, useId, useState } from "react";
import type { ExportInfo } from "@shared/ipc";
import { SIZES } from "@shared/options";
import type { Demo, Version } from "@shared/types";
import { api } from "@/lib/api";
import { download, export4k, saveReady4k } from "@/lib/orchestrator";
import { exportingNow } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";
import { arrowKeys } from "@/components/ui/controls";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/components/ui/cn";

// Export… (the preview header, Video › Export…): the latest version in HD (its mp4, saved at once) or 4K (rendered
// again at twice its size by an export job, followed as a card in the chat; once made it's kept and saves at once).
// HD is picked every time it opens. Sizes show once files.exportInfo answers; without it, the dimensions only.

/** "0.4 MB", "6.2 MB", "23 MB": decimal MB (as Finder shows them), one decimal under 10 MB. */
export const mb = (bytes: number) => {
  const n = bytes / 1e6;
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} MB`;
};

type Size = "hd" | "4k";

export function ExportDialog({ demo, v, onClose }: { demo: Demo; v: Version; onClose: () => void }) {
  const id = useId();
  const [size, setSize] = useState<Size>("hd");
  const [info, setInfo] = useState<ExportInfo | null>(null);
  useEffect(() => {
    let live = true;
    // Failed: the dimensions only, and 4K as not made.
    api.files.exportInfo({ video: v.video, html: v.html }).then((i) => live && setInfo(i), () => {});
    return () => {
      live = false;
    };
  }, [v.video, v.html]);
  // This version's 4K is exporting now (a running export card): not pickable until it ends.
  const exporting = exportingNow(demo, v.number);
  const made = exporting ? null : (info?.fourK ?? null);
  const [w, h] = SIZES[v.options.format];
  const choices: { id: Size; label: string; size: string; sub: string; ready?: boolean; disabled?: boolean }[] = [
    { id: "hd", label: "HD", size: `${w}×${h}${info ? ` · ${mb(info.hdBytes)}` : ""}`, sub: "Ready: saves at once." },
    {
      id: "4k",
      label: "4K",
      size: `${w * 2}×${h * 2}${!info || exporting ? "" : made ? ` · ${mb(made.bytes)}` : ` · about ${mb(info.hdBytes * 2.5)}`}`,
      sub: exporting ? "Exporting now. Follow it in the chat." : made ? "Made earlier: saves at once." : "Sharper. Renders again first, about three times as long as HD. You can keep working.",
      ready: !!made,
      disabled: exporting,
    },
  ];
  const save = () => {
    onClose();
    if (size === "hd") void download(demo.id);
    else if (made) void saveReady4k(demo.id, made.path);
    else void export4k(demo.id, v.number);
  };
  return (
    <Modal
      title={`Export v${v.number}`}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-sm">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="cta" onClick={save}>
            Save…
          </Button>
        </div>
      }
    >
      <div role="radiogroup" aria-label="Resolution" onKeyDown={arrowKeys} className="flex flex-col gap-sm">
        {choices.map((c) => {
          const on = c.id === size;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={c.disabled || undefined}
              aria-label={c.label}
              aria-describedby={`${id}-${c.id}-size ${id}-${c.id}-sub`}
              tabIndex={on ? 0 : -1}
              onClick={() => !c.disabled && setSize(c.id)}
              className={cn(
                "flex w-full items-start gap-md rounded-md border p-md text-left transition-[border-color,background-color] duration-(--rx-dur)",
                on ? "border-selected-border bg-selected-fill" : "border-border bg-surface-muted",
                c.disabled ? "cursor-default opacity-55" : !on && "hover:border-border-strong",
              )}
            >
              <span aria-hidden="true" className={cn("mt-inset grid size-3.5 shrink-0 place-items-center rounded-pill border-[1.5px]", on ? "border-text" : "border-border-strong")}>
                {on ? <span className="size-1.5 rounded-pill bg-text" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-xs text-subheadline font-semibold text-text">
                  {c.label}
                  {/* A size down from Tag's own, on the card's selected fill. */}
                  {c.ready ? <Tag className="h-4! bg-selected-fill! px-xs! text-caption!">Ready</Tag> : null}
                  <span id={`${id}-${c.id}-size`} className="ml-auto whitespace-nowrap font-mono text-caption text-subtle">
                    {c.size}
                  </span>
                </span>
                <span id={`${id}-${c.id}-sub`} className="block text-footnote text-subtle">
                  {c.sub}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
