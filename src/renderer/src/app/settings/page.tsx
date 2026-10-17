import { useState } from "react";
import { api } from "@/lib/api";
import { AgentStatus } from "@/components/agent-status";
import { useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// SetupGate keeps this page open while either CLI is connected.

export default function SettingsPage() {
  const cli = useStore((s) => s.cli);
  const codex = useStore((s) => s.codex);
  const connectCli = useStore((s) => s.connectCli);
  const toast = useToast((t) => t.show);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const [claude, codex] = await Promise.all([api.cli.detect("claude"), api.cli.detect("codex")].map((p) => p.catch(() => null)));
    setChecking(false);
    connectCli(claude, codex);
    if (claude || codex) toast("Agents checked");
  };
  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <h1 className="mb-2xl text-large-title tracking-tight">Agents</h1>
      <Card className="flex flex-col gap-xl">
        <div>
          <h2 className="text-headline font-semibold">Status</h2>
          <p className="mt-2xs text-subheadline text-muted">Replix runs these on this computer to read your code and make your videos. Pick a model per demo, next to Send.</p>
        </div>
        <AgentStatus agent="claude" cli={cli} />
        <AgentStatus agent="codex" cli={codex} />
        <div>
          <Button variant="secondary" size="regular" loading={checking} loadingText="Checking…" onClick={check}>
            Check again
          </Button>
        </div>
      </Card>
    </div>
  );
}
