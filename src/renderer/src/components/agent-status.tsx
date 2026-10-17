import { CheckCircle, Copy, WarningCircle } from "@phosphor-icons/react/ssr";
import { AGENTS } from "@shared/options";
import type { Agent, Cli } from "@shared/types";
import { tildePath } from "@/lib/claude-code";
import { useToast } from "@/lib/toast";
import { IconButton } from "@/components/ui/button";

export function AgentStatus({ agent, cli, optional = false }: { agent: Agent; cli: Cli | null; optional?: boolean }) {
  const info = AGENTS.find((a) => a.id === agent)!;
  const toast = useToast((s) => s.show);
  const Icon = cli ? CheckCircle : WarningCircle;
  return <div className="flex items-start gap-md">
    <Icon aria-hidden="true" weight="fill" className="mt-2xs size-5 shrink-0 text-muted" />
    <div className="min-w-0 flex-1">
      <p className="text-subheadline font-semibold">{info.label} {cli ? cli.version : "isn’t installed"}{!cli && optional ? <span className="ml-sm text-footnote font-normal text-subtle">Optional</span> : null}</p>
      {cli ? <p className="truncate font-mono text-footnote text-muted">{tildePath(cli.path)}</p> : optional ? <p className="text-footnote text-muted">You can add it later in Settings.</p> : <>
        <p className="mt-2xs text-subheadline text-muted">Install it, run <code className="font-mono">{agent}</code> once to sign in, then check again.</p>
        <div className="mt-md flex items-center gap-sm rounded-sm bg-surface-sunken py-2xs pl-md pr-2xs">
          <code className="min-w-0 flex-1 break-words font-mono text-footnote">{info.install}</code>
          <IconButton label={`Copy ${info.label} install command`} onClick={() => void navigator.clipboard.writeText(info.install).then(() => toast("Command copied"), () => toast(`Run this in a terminal: ${info.install}`))}><Copy aria-hidden="true" weight="bold" className="size-4" /></IconButton>
        </div>
      </>}
    </div>
  </div>;
}
