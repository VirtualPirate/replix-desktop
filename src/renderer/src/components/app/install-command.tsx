import { Copy } from "@phosphor-icons/react/ssr";
import type { AGENTS } from "@shared/options";
import { useToast } from "@/lib/toast";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

// An agent's install command with a copy button (setup, Settings › Agents).
export function InstallCommand({ agent, className }: { agent: (typeof AGENTS)[number]; className?: string }) {
  const toast = useToast((t) => t.show);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(agent.install);
      toast("Command copied");
    } catch {
      toast(`Run this in a terminal: ${agent.install}`);
    }
  };
  return (
    <div className={cn("mt-md flex items-center gap-sm rounded-sm bg-surface-sunken py-2xs pl-md pr-2xs", className)}>
      <code className="min-w-0 flex-1 break-words font-mono text-footnote text-text">{agent.install}</code>
      <IconButton label={`Copy ${agent.name} install command`} onClick={copy}>
        <Copy aria-hidden="true" weight="bold" className="size-4" />
      </IconButton>
    </div>
  );
}
