import { Crown, SidebarSimple } from "@phosphor-icons/react/ssr";
import type { Demo, Project } from "@shared/types";
import { isApple, shortcutLabel } from "@/lib/commands";
import { Logo } from "@/components/Logo";
import { IconButton } from "@/components/ui/button";
import { CommandButton, DRAG_REGION, SidebarToggle, TRAFFIC_LIGHTS_INSET, toolsKeys } from "@/components/app/app-shell";
import { cn } from "@/components/ui/cn";

// The workspace toolbar. Leading: show/hide chat (the workspace's sidebar),
// Replix / project / demo and its latest version ("Draft" before v1).
// Trailing: Upgrade to Pro (the crown alone), show/hide Tools (the inspector)
// and commands. Items are 8px apart.

/** Upgrade to Pro, quiet while the user works: a gold crown. A click does nothing yet. */
function UpgradeIcon() {
  return (
    <IconButton label="Upgrade to Pro" className="text-gold! hover:bg-gold/12! hover:text-gold-hi!">
      <Crown aria-hidden="true" weight="fill" className="size-3.5" />
    </IconButton>
  );
}

export function WorkspaceBar({
  project,
  demo,
  chatOpen,
  onToggleChat,
  toolsOpen,
  onToggleTools,
}: {
  project: Project;
  demo: Demo;
  chatOpen: boolean;
  onToggleChat: () => void;
  toolsOpen: boolean;
  onToggleTools: () => void;
}) {
  // macOS: the bar is the window's title bar (drag to move), clear of the traffic lights.
  const mac = isApple();
  const latest = demo.versions.at(-1);
  return (
    <header className={cn("flex h-(--rx-toolbar-h) shrink-0 items-center gap-sm border-b border-border bg-surface px-lg", mac && DRAG_REGION)} style={mac ? TRAFFIC_LIGHTS_INSET : undefined}>
      <SidebarToggle open={chatOpen} onToggle={onToggleChat} label="chat" />
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-sm text-subheadline">
        <a href="#/" className="rounded-pill">
          <Logo size="sm" />
        </a>
        <span aria-hidden="true" className="text-subtle">
          /
        </span>
        <a href={`#/p/${project.id}`} className="max-w-48 truncate rounded-pill text-muted transition-colors duration-(--rx-dur) hover:text-text">
          {project.name}
        </a>
        <span aria-hidden="true" className="text-subtle">
          /
        </span>
        <span aria-current="page" className="truncate font-medium text-text">
          {demo.name}
        </span>
      </nav>
      <span className="shrink-0 rounded-pill border border-border px-md font-mono text-footnote text-subtle">{latest ? `v${latest.number}` : "Draft"}</span>
      <div className="ml-auto flex items-center gap-sm">
        <UpgradeIcon />
        <IconButton label={`${toolsOpen ? "Hide" : "Show"} tools (${shortcutLabel(toolsKeys)})`} aria-pressed={toolsOpen} active={toolsOpen} data-cmd="toggle-tools" onClick={onToggleTools}>
          <SidebarSimple aria-hidden="true" weight="bold" className="size-4 -scale-x-100" />
        </IconButton>
        <CommandButton />
      </div>
    </header>
  );
}
