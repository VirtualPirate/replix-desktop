import { DownloadSimple, LinkSimple } from "@phosphor-icons/react/ssr";
import { useStore } from "@/lib/store";
import VIDEO_SRC from "@/assets/taskly-demo.mp4";
import { Button, buttonClasses, type ControlSize } from "@/components/ui/button";
import { useReadyUi } from "./ready-ui";

// MOCK (phase 1): one placeholder video for every version.
export { VIDEO_SRC };

/** Downloads the version on screen and remembers it was downloaded, which opens the ready state. */
export function DownloadButton({
  size = "regular",
  label = "Download",
  className,
  fileName = "demo.mp4",
  demoId,
  version,
  variant = "cta",
  icon = true,
}: {
  size?: ControlSize;
  label?: string;
  className?: string;
  fileName?: string;
  demoId?: string;
  version?: number | null;
  variant?: "cta" | "secondary";
  icon?: boolean;
}) {
  return (
    <a
      href={VIDEO_SRC}
      download={fileName}
      data-cmd="download"
      className={buttonClasses(variant, size, className)}
      onClick={() => {
        if (demoId && version) useStore.getState().markDownloaded(demoId, version);
      }}
    >
      {icon ? <DownloadSimple aria-hidden="true" weight="bold" className="size-4" /> : null}
      {label}
    </a>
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
