import { useState } from "react";
import { CheckCircle } from "@phosphor-icons/react/ssr";
import { api } from "@/lib/api";
import { tildePath } from "@/lib/claude-code";
import { useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Settings: the Claude Code CLI Replix runs. SetupGate (root layout) keeps
// this page behind setup, so the CLI is known here; if Check again can't find
// it anymore, the gate takes over and shows how to install it.

export default function SettingsPage() {
  const cli = useStore((s) => s.cli)!;
  const connectCli = useStore((s) => s.connectCli);
  const toast = useToast((t) => t.show);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const found = await api.cli.detect().catch(() => null);
    setChecking(false);
    connectCli(found);
    if (found) toast(`Claude Code ${found.version} is ready`);
  };
  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <h1 className="mb-2xl text-large-title tracking-tight">Claude Code</h1>
      <Card className="flex flex-col gap-xl">
        <div>
          <h2 className="text-headline font-semibold">Status</h2>
          <p className="mt-2xs text-subheadline text-muted">Replix runs Claude Code on this computer to read your code and make your videos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-lg">
          <CheckCircle aria-hidden="true" weight="fill" className="size-5 shrink-0 text-text" />
          <div className="min-w-0 flex-1">
            <p className="text-subheadline font-semibold">Claude Code {cli.version}</p>
            <p className="truncate font-mono text-footnote text-muted">{tildePath(cli.path)}</p>
          </div>
          <Button variant="secondary" size="regular" loading={checking} loadingText="Checking…" onClick={check}>
            Check again
          </Button>
        </div>
      </Card>
    </div>
  );
}
