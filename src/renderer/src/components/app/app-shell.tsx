import type { ReactNode } from "react";
import { Archive, Command as CommandIcon, Crown, MusicNotes, Plus, SidebarSimple, SquaresFour, TerminalWindow, User } from "@phosphor-icons/react/ssr";
import { VERIFY_EMAIL_TO_DOWNLOAD } from "@shared/options";
import { navigate, usePathname, useSearchParams } from "@/router/navigation";
import { hasAgent, pendingRun, useStore } from "@/lib/store";
import { stop } from "@/lib/orchestrator";
import { pickMusic } from "@/lib/music";
import { useLayout } from "@/lib/layout";
import { checkForUpdates, useUpdates } from "@/lib/updates";
import { WIDE, useMedia } from "@/lib/use-media";
import { keepFocus } from "@/lib/focus";
import { isApple, shortcutLabel, useCommandMenu, useShortcuts, type Command } from "@/lib/commands";
import { Logo } from "@/components/Logo";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { StyleBrowserHost } from "@/components/workspace/style-picker";
import { VerifyEmailDialog } from "@/components/workspace/verify-email";
import { CommandMenu } from "./command-menu";
import { isOpenRoute } from "./setup-gate";

// The window: a sidebar + detail split (NavigationSplitView) with a toolbar
// over the detail, on Projects, a project and Settings. Onboarding, setup
// and the demo workspace (which has its own split: chat | preview | tools)
// render without it. The frame also owns the app's
// commands (the menu bar, see lib/commands.ts), the command menu, the verify-email dialog and the style browser.

const isWorkspace = (path: string) => /^\/p\/[^/]+\/d\//.test(path);
const hasShell = (path: string) => !isOpenRoute(path) && !isWorkspace(path);

// ---- Window chrome (macOS) -----------------------------------------------
// The window has no title bar there (titleBarStyle "hiddenInset"): the traffic
// lights sit over the top-left corner and the toolbars move the window.

/** Room for the traffic lights at the leading edge of a toolbar. */
export const TRAFFIC_LIGHTS_INSET = { paddingLeft: 80 } as const;
/** Lets a toolbar move the window; its controls stay clickable. */
export const DRAG_REGION = "[-webkit-app-region:drag] [&_a,&_button,&_input,&_select]:[-webkit-app-region:no-drag]";

// ---- Toolbar items -------------------------------------------------------

export const sidebarKeys = { key: "s", mod: true, ctrl: true } as const;
export const toolsKeys = { key: "i", mod: true } as const;
/** Browse Styles: the style browser (workspace/style-picker.tsx). */
export const stylesKeys = { key: "/", mod: true } as const;
const commandKeys = { key: "k", mod: true } as const;

/** Leading toolbar item: show/hide the sidebar (in the workspace: the chat). */
export function SidebarToggle({ open, onToggle, label = "sidebar" }: { open: boolean; onToggle: () => void; label?: string }) {
  const text = `${open ? "Hide" : "Show"} ${label} (${shortcutLabel(sidebarKeys)})`;
  return (
    <IconButton label={text} aria-pressed={open} data-cmd={`toggle-${label}`} onClick={onToggle}>
      <SidebarSimple aria-hidden="true" weight="bold" className="size-4" />
    </IconButton>
  );
}

/** Opens the command menu: the menu bar, with every command and shortcut. */
export function CommandButton() {
  return (
    <IconButton label={`Commands (${shortcutLabel(commandKeys)})`} onClick={() => useCommandMenu.setState({ open: true })}>
      <CommandIcon aria-hidden="true" weight="bold" className="size-4" />
    </IconButton>
  );
}

/** Upgrade to Pro: a crown and its label, the crown alone below 640px. A click does nothing yet. */
export function UpgradeButton() {
  return (
    <Button
      variant="gold-outline"
      title="Upgrade to Pro"
      icon={<Crown aria-hidden="true" weight="fill" className="size-3.5" />}
      className="max-sm:size-(--rx-control-md) max-sm:border-transparent max-sm:px-0 max-sm:hover:border-transparent max-sm:hover:text-gold-hi"
    >
      <span className="max-sm:sr-only">Upgrade to Pro</span>
    </Button>
  );
}

// ---- Sidebar -------------------------------------------------------------

type NavItem = { href: string; label: string; icon: ReactNode; count?: number; current: boolean };

function NavSection({ title, items }: { title: string; items: NavItem[] }) {
  return (
    <div className="flex flex-col gap-inset">
      <h2 className="px-sm pb-2xs text-caption font-semibold text-subtle">{title}</h2>
      {items.map((it) => (
        <a
          key={it.href}
          href={`#${it.href}`}
          aria-current={it.current ? "page" : undefined}
          className={cn(
            "flex h-(--rx-control-lg) items-center gap-sm rounded-xs px-sm text-subheadline transition-colors duration-(--rx-dur-fast) pointer-coarse:min-h-(--rx-touch-target)",
            it.current ? "bg-selected-fill font-medium text-text" : "text-muted hover:bg-surface-muted hover:text-text",
          )}
        >
          {it.icon}
          <span className="min-w-0 flex-1 truncate">{it.label}</span>
          {it.count !== undefined ? <span className="tabular text-footnote text-subtle">{it.count}</span> : null}
        </a>
      ))}
    </div>
  );
}

function SidebarNav() {
  const path = usePathname();
  const params = useSearchParams();
  const projects = useStore((s) => s.projects);
  const tracks = useStore((s) => s.tracks.filter((t) => !t.removed).length);
  const projectId = path.match(/^\/p\/([^/]+)/)?.[1];
  const project = projects.find((p) => p.id === projectId);
  const archivedView = path === "/" ? params.get("view") === "archived" : !!project?.archived;
  const onProjects = path === "/" || !!project;
  const icon = "size-4 shrink-0";
  return (
    <nav aria-label="Sidebar" className="flex flex-col gap-xl px-sm py-md">
      <NavSection
        title="Projects"
        items={[
          { href: "/", label: "Active", icon: <SquaresFour aria-hidden="true" weight="bold" className={icon} />, count: projects.filter((p) => !p.archived).length, current: onProjects && !archivedView },
          { href: "/?view=archived", label: "Archived", icon: <Archive aria-hidden="true" weight="bold" className={icon} />, count: projects.filter((p) => p.archived).length, current: onProjects && archivedView },
        ]}
      />
      <NavSection title="Library" items={[{ href: "/music", label: "Music", icon: <MusicNotes aria-hidden="true" weight="bold" className={icon} />, count: tracks, current: path === "/music" }]} />
      <NavSection
        title="Settings"
        items={[
          { href: "/settings", label: "Agents", icon: <TerminalWindow aria-hidden="true" weight="bold" className={icon} />, current: path === "/settings" },
          ...(VERIFY_EMAIL_TO_DOWNLOAD ? [{ href: "/settings/account", label: "Account", icon: <User aria-hidden="true" weight="bold" className={icon} />, current: path === "/settings/account" }] : []),
        ]}
      />
    </nav>
  );
}

/** A column that the toolbar's toggle collapses to nothing, at every width. */
function Sidebar({ open }: { open: boolean }) {
  const mac = isApple();
  return (
    <aside
      aria-label="Sidebar"
      inert={!open}
      className={cn(
        "sticky top-0 h-dvh shrink-0 overflow-hidden border-border bg-surface transition-[width] duration-(--rx-dur-slow) ease-rx motion-reduce:transition-none",
        open ? "w-(--rx-sidebar-w) border-r" : "w-0",
      )}
    >
      <div className="flex h-full w-(--rx-sidebar-w) flex-col">
        <div className={cn("flex h-(--rx-toolbar-h) shrink-0 items-center px-lg", mac && DRAG_REGION)} style={mac ? TRAFFIC_LIGHTS_INSET : undefined}>
          <a href="#/" className="rounded-xs">
            <Logo size="sm" />
          </a>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <SidebarNav />
        </div>
      </div>
    </aside>
  );
}

// ---- Toolbar -------------------------------------------------------------

function Toolbar({ sidebarOpen, onToggleSidebar }: { sidebarOpen: boolean; onToggleSidebar: () => void }) {
  const path = usePathname();
  const projectId = path.match(/^\/p\/([^/]+)/)?.[1];
  const project = useStore((s) => s.projects.find((p) => p.id === projectId));
  const crumb = project
    ? { href: `/p/${project.id}`, label: project.name }
    : path.startsWith("/settings")
      ? { href: "/settings", label: "Settings" }
      : path === "/new"
        ? { href: "/new", label: "New project" }
        : path === "/music"
          ? { href: "/music", label: "Music" }
          : { href: "/", label: "Projects" };
  // macOS: the traffic lights sit over the sidebar while it's open, else over the toolbar.
  const mac = isApple();
  return (
    <header
      className={cn("sticky top-0 z-30 flex h-(--rx-toolbar-h) shrink-0 items-center gap-sm border-b border-border bg-bg/95 px-lg backdrop-blur-sm", mac && DRAG_REGION)}
      style={mac && !sidebarOpen ? TRAFFIC_LIGHTS_INSET : undefined}
    >
      {/* Leading (navigation) items */}
      <SidebarToggle open={sidebarOpen} onToggle={keepFocus("toggle-sidebar", onToggleSidebar)} />
      {!sidebarOpen ? (
        <>
          <a href="#/" className="rounded-xs">
            <Logo size="sm" />
          </a>
          <span aria-hidden="true" className="text-subheadline text-subtle">
            /
          </span>
        </>
      ) : null}
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-sm text-subheadline">
        {project ? (
          <>
            <a href="#/" className="shrink-0 rounded-xs text-muted transition-colors duration-(--rx-dur) hover:text-text">
              Projects
            </a>
            <span aria-hidden="true" className="text-subtle">
              /
            </span>
          </>
        ) : null}
        <a href={`#${crumb.href}`} aria-current="page" className="truncate rounded-xs font-semibold text-text">
          {crumb.label}
        </a>
      </nav>
      {/* Trailing items: Upgrade to Pro, the primary action, commands. */}
      <div className="ml-auto flex items-center gap-sm">
        <UpgradeButton />
        {path === "/" ? (
          <ButtonLink href="/new" data-cmd="new-project" icon={<Plus aria-hidden="true" weight="bold" className="size-3.5" />}>
            New project
          </ButtonLink>
        ) : null}
        {path === "/music" ? (
          <Button icon={<Plus aria-hidden="true" weight="bold" className="size-3.5" />} onClick={pickMusic}>
            Add music
          </Button>
        ) : null}
        <CommandButton />
      </div>
    </header>
  );
}

function AppShell({ children }: { children: ReactNode }) {
  const sidebar = useLayout((s) => s.sidebar);
  const toggle = useLayout((s) => s.toggle);
  return (
    <div className="flex min-h-dvh min-w-(--rx-window-min-w)">
      <Sidebar open={sidebar} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Toolbar sidebarOpen={sidebar} onToggleSidebar={() => toggle("sidebar")} />
        <main id="main" className="no-ring min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}

// ---- Commands ------------------------------------------------------------

/** The visible, enabled control a command mirrors (data-cmd="…"), if any. */
function target(name: string) {
  return [...document.querySelectorAll<HTMLElement>(`[data-cmd="${name}"]`)].find(
    (el) => el.getClientRects().length > 0 && !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true" && !el.closest("[inert]"),
  );
}

/** Clicks (or focuses, for a field) the on-screen control a command mirrors, so both behave the same. */
function clickTarget(name: string) {
  const el = target(name);
  if (el instanceof HTMLInputElement) el.focus();
  else el?.click();
}

function AppCommands() {
  const path = usePathname();
  const agent = useStore(hasAgent);
  const layout = useLayout();
  const wide = useMedia(WIDE);
  const projectId = path.match(/^\/p\/([^/]+)/)?.[1];
  const workspace = isWorkspace(path);
  const demo = useStore((s) => (workspace ? s.demos.find((d) => d.id === path.split("/")[4]) : undefined));
  const pending = demo && pendingRun(demo);
  const mirror = (id: string, menu: Command["menu"], label: string, name: string, keys?: Command["keys"]): Command => ({ id, menu, label, keys, run: () => clickTarget(name), when: () => !!target(name) });

  const commands: Command[] = [
    { id: "view.commands", menu: "View", label: "Commands…", keys: commandKeys, global: true, run: () => useCommandMenu.setState((s) => ({ open: !s.open })) },
    { id: "app.updates", menu: "Replix", label: "Check for Updates…", when: () => useUpdates.getState().enabled, run: () => void checkForUpdates() },
    ...(agent
      ? ([
          { id: "app.settings", menu: "Replix", label: "Settings…", keys: { key: ",", mod: true }, global: true, run: () => navigate("/settings") },
          { id: "file.new-project", menu: "File", label: "New Project", keys: { key: "n", mod: true, alt: true }, global: true, run: () => navigate("/new") },
          // In a project or one of its demos: a new demo in that project.
          { id: "file.new-demo", menu: "File", label: "New Demo", when: () => !!projectId, run: () => projectId && navigate(`/p/${projectId}/d/${useStore.getState().createDemo(projectId)}`) },
          { id: "file.close", menu: "File", label: "Close", keys: { key: "w", mod: true, alt: true }, global: true, when: () => path !== "/", run: () => navigate(workspace ? `/p/${path.split("/")[2]}` : "/") },
          mirror("edit.find", "Edit", "Find Projects", "search", { key: "f", mod: true }),
          {
            id: "view.sidebar",
            menu: "View",
            label: workspace ? ((wide ? layout.chat : layout.pane === "chat") ? "Hide Chat" : "Show Chat") : layout.sidebar ? "Hide Sidebar" : "Show Sidebar",
            keys: sidebarKeys,
            global: true,
            when: () => workspace || hasShell(path),
            // In the workspace the toolbar button knows the layout (a pane below 1000px).
            run: () => clickTarget(workspace ? "toggle-chat" : "toggle-sidebar"),
          },
          { ...mirror("view.inspector", "View", (wide ? layout.inspector : layout.pane === "tools") ? "Hide Tools" : "Show Tools", "toggle-tools", toolsKeys), global: true },
          // While the thread's Browse button is on screen: not during a run, after v1, or on the Preview pane below 1000px.
          { ...mirror("video.styles", "Video", "Browse Styles…", "browse-styles", stylesKeys), global: true },
          // A demo with a version: from any pane (below 1000px, Play/Pause shows the Preview pane first).
          {
            id: "video.play",
            menu: "Video",
            label: "Play/Pause",
            when: () => !!demo?.versions.length,
            run: () => {
              if (!target("play")) layout.show("preview");
              requestAnimationFrame(() => clickTarget("play"));
            },
          },
          // The preview header's Export… (below 1000px, the Preview pane shows first): its dialog.
          {
            id: "video.export",
            menu: "Video",
            label: "Export…",
            when: () => !!demo?.versions.length,
            run: () => {
              if (!target("export")) layout.show("preview");
              requestAnimationFrame(() => clickTarget("export"));
            },
          },
          // The open demo's run in progress, from any pane: what its Stop button does, without the focus move.
          {
            id: "video.stop",
            menu: "Video",
            label: pending ? `Stop ${pending.kind === "make" ? "making" : "rendering"} v${pending.version}` : "Stop",
            keys: { key: ".", mod: true },
            global: true,
            when: () => !!pending && !useStore.getState().stopping.includes(pending.id),
            run: () => demo && void stop(demo.id),
          },
          { id: "go.active", menu: "Go", label: "Projects", run: () => navigate("/") },
          { id: "go.archived", menu: "Go", label: "Archived Projects", run: () => navigate("/?view=archived") },
          { id: "go.agents", menu: "Go", label: "Agents", run: () => navigate("/settings") },
          ...(VERIFY_EMAIL_TO_DOWNLOAD ? [{ id: "go.account", menu: "Go", label: "Account", run: () => navigate("/settings/account") } satisfies Command] : []),
        ] satisfies Command[])
      : []),
  ];
  useShortcuts(commands);
  return <CommandMenu commands={commands} />;
}

// ---- Frame ---------------------------------------------------------------

/** Wraps every page (app/layout.tsx). */
export function AppFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const agent = useStore(hasAgent);
  return (
    <>
      <AppCommands />
      {/* Export…'s verify dialog: from the preview, the menu bar and ⌘K alike, and Settings › Account. */}
      <VerifyEmailDialog />
      {/* Choose a style: from a draft demo's chat (Browse, the Style menu, ⌘/) and from a style's toast. */}
      <StyleBrowserHost />
      {/* Onboarding and setup have no toolbar: on macOS a strip along the top moves the window. */}
      {isApple() && isOpenRoute(path) ? <div aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-7 [-webkit-app-region:drag]" /> : null}
      {hasShell(path) && agent ? <AppShell>{children}</AppShell> : <main id="main" className="no-ring">{children}</main>}
    </>
  );
}
