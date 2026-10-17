import { api } from "@/lib/api";
import { pendingRun, useStore } from "@/lib/store";
import { useUpdates } from "@/lib/updates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Bottom right, over every page: a downloaded update (Restart), or, where the app can't install it
// (macOS, a deb), a newer version on the releases page (Download). Silent while it checks or downloads,
// and on errors: an update nobody asked for isn't worth interrupting for.
export function UpdateBanner() {
  const { state, canInstall, dismissed } = useUpdates();
  // Restarting kills a running agent (Claude Code, Codex) or render: the run would be lost (and paid for).
  const busy = useStore((s) => s.demos.some((d) => pendingRun(d)));
  const ready = state.status === "ready";
  if (!(ready || (state.status === "available" && !canInstall)) || dismissed === state.version) return null;
  return (
    <Card role="status" aria-live="polite" padding="sm" className="fixed right-lg bottom-lg z-40 flex max-w-(--rx-dialog-sm-w) items-center gap-lg shadow-lg">
      <div className="min-w-0 flex-1">
        <p className="text-subheadline font-semibold">
          Replix {state.version} {ready ? "is ready" : "is available"}
        </p>
        {ready && busy ? <p className="mt-2xs text-footnote text-muted">Restart once your video is done.</p> : null}
      </div>
      <Button variant="ghost" onClick={() => useUpdates.setState({ dismissed: state.version })}>
        Later
      </Button>
      <Button disabled={ready && busy} onClick={() => void api.updates.install()}>
        {ready ? "Restart" : "Download"}
      </Button>
    </Card>
  );
}
