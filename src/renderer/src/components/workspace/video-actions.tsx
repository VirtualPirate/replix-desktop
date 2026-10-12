import { useState } from "react";
import { DownloadSimple, LinkSimple } from "@phosphor-icons/react/ssr";
import { downloadVersion } from "@/lib/orchestrator";
import { Button, type ControlSize } from "@/components/ui/button";
import { useReadyUi } from "./ready-ui";

/** Saves the version's mp4 (save dialog) and remembers the download, which opens the ready state. */
export function DownloadButton({
  size = "regular",
  label = "Download",
  className,
  demoId,
  version,
  variant = "cta",
  icon = true,
}: {
  size?: ControlSize;
  label?: string;
  className?: string;
  /** Unused: the orchestrator names the file. Kept so existing call sites compile. */
  fileName?: string;
  demoId?: string;
  version?: number | null;
  variant?: "cta" | "secondary";
  icon?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      data-cmd="download"
      disabled={!demoId || !version}
      aria-busy={saving || undefined}
      icon={icon ? <DownloadSimple aria-hidden="true" weight="bold" className="size-4" /> : undefined}
      onClick={() => {
        if (!demoId || !version || saving) return;
        setSaving(true);
        void downloadVersion(demoId, version).finally(() => setSaving(false));
      }}
    >
      {label}
    </Button>
  );
}

/** Opens "Share a link": what Replix protected, who can watch, and the link to copy. */
export function ShareLinkButton({ size = "regular", className }: { size?: ControlSize; className?: string }) {
  return (
    <Button
      variant="secondary"
      size={size}
      className={className}
      data-cmd="share-link"
      icon={<LinkSimple aria-hidden="true" weight="bold" className="size-4" />}
      onClick={() => useReadyUi.getState().show("share")}
    >
      Share a link
    </Button>
  );
}
