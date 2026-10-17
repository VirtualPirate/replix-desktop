import { useState } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react/ssr";
import { AGENTS } from "@shared/options";
import { api } from "@/lib/api";
import { tildePath } from "@/lib/tilde-path";
import { agentCli, useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { InstallCommand } from "@/components/app/install-command";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Settings › Agents: the agents' CLIs Replix runs. SetupGate (root layout) keeps this page behind setup, so
// at least one is known here; if Check again finds neither anymore, the gate takes over and shows how to
// install them.

export default function SettingsPage() {
  const clis = { claude: useStore((s) => agentCli(s, "claude")), codex: useStore((s) => agentCli(s, "codex")) };
  const connectCli = useStore((s) => s.connectCli);
  const toast = useToast((t) => t.show);
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    const found = await api.cli.detect().catch(() => ({ claude: null, codex: null }));
    setChecking(false);
    connectCli(found);
    // "Claude Code 2.1.296 is ready", "Claude Code 2.1.296 and Codex 0.162.1 are ready"
    const ready = AGENTS.flatMap((a) => (found[a.id] ? [`${a.name} ${found[a.id]!.version}`] : []));
    if (ready.length) toast(`${ready.join(" and ")} ${ready.length > 1 ? "are" : "is"} ready`);
  };
  return (
    <div className="mx-auto max-w-(--rx-narrow-w) p-lg">
      <h1 className="mb-2xl text-large-title tracking-tight">Agents</h1>
      <Card className="flex flex-col gap-xl">
        <div>
          <h2 className="text-headline font-semibold">Status</h2>
          <p className="mt-2xs text-subheadline text-muted">Replix runs these on this computer to read your code and make your videos. Pick a model per demo, next to Send.</p>
        </div>
        {AGENTS.map((a) => {
          const cli = clis[a.id];
          return (
            <div key={a.id} className="flex flex-wrap items-start gap-lg border-border [&+&]:border-t [&+&]:pt-xl">
              {cli ? (
                <>
                  <CheckCircle aria-hidden="true" weight="fill" className="size-5 shrink-0 text-text" />
                  <div className="min-w-0 flex-1">
                    <p className="text-subheadline font-semibold">
                      {a.name} {cli.version}
                    </p>
                    <p className="truncate font-mono text-footnote text-muted">{tildePath(cli.path)}</p>
                  </div>
                </>
              ) : (
                <>
                  <WarningCircle aria-hidden="true" weight="fill" className="size-5 shrink-0 text-danger" />
                  <div className="min-w-0 flex-1">
                    <p className="text-subheadline font-semibold">{a.name} isn&rsquo;t installed</p>
                    <p className="mt-2xs text-subheadline text-muted">
                      Install it, run <code className="font-mono">{a.bin}</code> once to sign in, then check again.
                    </p>
                    <InstallCommand agent={a} className="max-w-105" />
                  </div>
                </>
              )}
            </div>
          );
        })}
        <div>
          <Button variant="secondary" size="regular" loading={checking} loadingText="Checking…" onClick={check}>
            Check again
          </Button>
        </div>
      </Card>
    </div>
  );
}
