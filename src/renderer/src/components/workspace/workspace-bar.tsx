import Link from "@/router/link";
import { CaretDown, Check, SidebarSimple } from "@phosphor-icons/react/ssr";
import { useStore, type Workspace } from "@/lib/store";
import { Logo } from "@/components/Logo";
import { Menu } from "@/components/ui/menu";
import { IconButton } from "@/components/ui/button";
import { CommandButton, DRAG_REGION, SidebarToggle, TRAFFIC_LIGHTS_INSET, useTrafficLights } from "@/components/app/app-shell";
import { cn } from "@/components/ui/cn";
import { shortcutLabel } from "@/lib/commands";

// The workspace toolbar. Leading: show/hide chat (the workspace's sidebar),
// Replix / project / demo and the version on screen (switchable). Trailing:
// show/hide Tools (the inspector) and commands. Items are
// 8px apart.

const when = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function VersionPicker({ project }: { project: Workspace }) {
  const loadVersion = useStore((s) => s.loadVersion);
  const versions = [...project.versions].sort((a, b) => b.number - a.number);
  if (!versions.length) {
    return <span className="rounded-pill border border-border px-md py-inset font-mono text-footnote text-subtle">Draft</span>;
  }
  const busy = project.phase === "creating";
  // What's on screen: a saved version or a new draft.
  const next = versions[0].number + 1;
  const shown = project.version ? `v${project.version}` : `v${next} draft`;
  const note = project.basedOn ? `from v${project.basedOn}` : project.needsUpdate ? "edited" : null;
  return (
    <Menu
      label={`${shown}, choose a version`}
      align="start"
      className="w-64"
      triggerClassName="inline-flex h-(--rx-control-md) items-center gap-2xs border border-border bg-surface px-md font-mono text-footnote text-text transition-colors duration-(--rx-dur) hover:border-border-strong"
      trigger={
        <>
          {shown}
          {note ? <span className="ml-2xs text-subtle">· {note}</span> : null}
          <CaretDown aria-hidden="true" weight="bold" className="size-3 text-muted" />
        </>
      }
      header={<p className="text-footnote text-subtle">{busy ? "Creating a new version…" : "Versions"}</p>}
      items={versions.map((v) => ({
        label: `v${v.number}${v.name ? ` · ${v.name}` : ""} · ${when.format(v.createdAt)}`,
        icon: <Check aria-hidden="true" weight="bold" className={v.number === project.version ? "size-4 text-text" : "size-4 opacity-0"} />,
        onSelect: () => !busy && loadVersion(project.id, v.number),
      }))}
    />
  );
}

export function WorkspaceBar({
  project,
  chatOpen,
  onToggleChat,
  tools,
  toolsOpen,
  onToggleTools,
}: {
  project: Workspace;
  chatOpen: boolean;
  onToggleChat: () => void;
  /** Whether this phase has a Tools panel. */
  tools: boolean;
  toolsOpen: boolean;
  onToggleTools: () => void;
}) {
  // macOS: the bar is the window's title bar (drag to move), clear of the traffic lights.
  const mac = useTrafficLights();
  return (
    <header className={cn("flex h-(--rx-toolbar-h) shrink-0 items-center gap-sm border-b border-border bg-surface px-lg", mac && DRAG_REGION)} style={mac ? TRAFFIC_LIGHTS_INSET : undefined}>
      <SidebarToggle open={chatOpen} onToggle={onToggleChat} label="chat" />
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-sm text-subheadline">
        <Link href="/" className="rounded-pill">
          <Logo size="sm" />
        </Link>
        <span aria-hidden="true" className="text-subtle">
          /
        </span>
        <Link href={`/p/${project.projectId}`} className="max-w-48 truncate rounded-pill text-muted transition-colors duration-(--rx-dur) hover:text-text">
          {project.name}
        </Link>
        <span aria-hidden="true" className="text-subtle">
          /
        </span>
        <span aria-current="page" className="truncate font-medium text-text">
          {project.demoName}
        </span>
      </nav>
      <VersionPicker project={project} />
      <div className="ml-auto flex items-center gap-sm">
        {tools ? (
          <IconButton label={`${toolsOpen ? "Hide" : "Show"} tools (${shortcutLabel({ key: "i", mod: true, ctrl: true })})`} aria-pressed={toolsOpen} onClick={onToggleTools}>
            <SidebarSimple aria-hidden="true" weight="bold" className="size-4 -scale-x-100" />
          </IconButton>
        ) : null}
        <CommandButton />
      </div>
    </header>
  );
}
