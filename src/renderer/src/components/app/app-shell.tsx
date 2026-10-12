import Link from "@/router/link";
import { usePathname, useRouter, useSearchParams } from "@/router/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { Archive, Command as CommandIcon, GearSix, Plus, SidebarSimple, SquaresFour, TerminalWindow } from "@phosphor-icons/react/ssr";
import { create } from "zustand";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";
import { useLayout } from "@/lib/layout";
import { DESKTOP, useMedia } from "@/lib/use-media";
import { isApple, shortcutLabel, useCommandRegistry, useCommands, useShortcuts, type Command } from "@/lib/commands";
import { Logo } from "@/components/Logo";
import { ButtonLink, IconButton } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { HelpDialogHost, useHelpDialog } from "./top-bar";
import { CommandMenu } from "./command-menu";
import { isOpenRoute } from "./setup-gate";

// The window: a sidebar + detail split (NavigationSplitView) with a toolbar
// over the detail, on Projects, a project and Settings. Onboarding, setup,
// share pages and the demo workspace (which has its own split: chat |
// canvas | tools) render without it. The frame also owns the app's
// commands (the menu bar, see lib/commands.ts) and the command menu.

const isWorkspace = (path: string) => /^\/p\/[^/]+\/d\//.test(path);
const hasShell = (path: string) => !isOpenRoute(path) && !isWorkspace(path);

// ---- Window chrome (macOS) -----------------------------------------------

/**
 * True on macOS, where the window has no title bar (titleBarStyle
 * "hiddenInset"): the traffic lights sit over the top-left corner and the
 * toolbars are what you drag the window by.
 */
export const useTrafficLights = create<boolean>(() => false);
/** Room for the traffic lights at the leading edge of a toolbar. */
export const TRAFFIC_LIGHTS_INSET = { paddingLeft: 80 } as const;
/** Lets a toolbar move the window; its controls stay clickable. */
export const DRAG_REGION = "[-webkit-app-region:drag] [&_a,&_button,&_input,&_select]:[-webkit-app-region:no-drag]";

// ---- Toolbar items -------------------------------------------------------

export const sidebarKeys = { key: "s", mod: true, ctrl: true } as const;
export const commandKeys = { key: "k", mod: true } as const;

/** Leading toolbar item: show/hide the sidebar. */
export function SidebarToggle({ open, onToggle, label = "sidebar" }: { open: boolean; onToggle: () => void; label?: string }) {
  const text = `${open ? "Hide" : "Show"} ${label} (${shortcutLabel(sidebarKeys)})`;
  return (
    <IconButton label={text} aria-pressed={open} onClick={onToggle}>
      <SidebarSimple aria-hidden="true" weight="bold" className="size-4" />
    </IconButton>
  );
}

/** Opens the command menu: the menu bar, with every command and shortcut. */
export function CommandButton() {
  const setOpen = useCommandRegistry((s) => s.setOpen);
  return (
    <IconButton label={`Commands (${shortcutLabel(commandKeys)})`} onClick={() => setOpen(true)}>
      <CommandIcon aria-hidden="true" weight="bold" className="size-4" />
    </IconButton>
  );
}

// ---- Sidebar -------------------------------------------------------------

type NavItem = { href: string; label: string; icon: ReactNode; count?: number; current: boolean };

function NavSection({ title, items, onNavigate }: { title: string; items: NavItem[]; onNavigate?: () => void }) {
  return (
    <div className="flex flex-col gap-inset">
      <h2 className="px-sm pb-2xs text-caption font-semibold text-subtle">{title}</h2>
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          aria-current={it.current ? "page" : undefined}
          onClick={onNavigate}
          className={cn(
            "flex h-(--rx-control-lg) items-center gap-sm rounded-xs px-sm text-subheadline transition-colors duration-(--rx-dur-fast) pointer-coarse:min-h-(--rx-touch-target)",
            it.current ? "bg-selected-fill font-medium text-text" : "text-muted hover:bg-surface-muted hover:text-text",
          )}
        >
          {it.icon}
          <span className="min-w-0 flex-1 truncate">{it.label}</span>
          {it.count !== undefined ? <span className="tabular text-footnote text-subtle">{it.count}</span> : null}
        </Link>
      ))}
    </div>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const params = useSearchParams();
  const projects = useStore((s) => s.projects);
  const projectId = path.match(/^\/p\/([^/]+)/)?.[1];
  const project = projects.find((p) => p.id === projectId);
  const archivedView = path === "/" ? params.get("view") === "archived" : !!project?.archived;
  const onProjects = path === "/" || !!project;
  const tab = path === "/settings" ? (params.get("tab") ?? "general") : null;
  const icon = "size-4 shrink-0";
  return (
    <nav aria-label="Sidebar" className="flex flex-col gap-xl px-sm py-md">
      <NavSection
        title="Projects"
        onNavigate={onNavigate}
        items={[
          { href: "/", label: "Active", icon: <SquaresFour aria-hidden="true" weight="bold" className={icon} />, count: projects.filter((p) => !p.archived).length, current: onProjects && !archivedView },
          { href: "/?view=archived", label: "Archived", icon: <Archive aria-hidden="true" weight="bold" className={icon} />, count: projects.filter((p) => p.archived).length, current: onProjects && archivedView },
        ]}
      />
      <NavSection
        title="Settings"
        onNavigate={onNavigate}
        items={[
          { href: "/settings?tab=general", label: "General", icon: <GearSix aria-hidden="true" weight="bold" className={icon} />, current: tab === "general" },
          { href: "/settings?tab=claude", label: "Claude Code", icon: <TerminalWindow aria-hidden="true" weight="bold" className={icon} />, current: tab === "claude" },
        ]}
      />
    </nav>
  );
}

function Sidebar({ open, drawer, onClose }: { open: boolean; drawer: boolean; onClose: () => void }) {
  const mac = useTrafficLights();
  return (
    <>
      {/* Phones and tablets: the sidebar slides over the content. */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn("fixed inset-0 z-40 bg-overlay transition-opacity duration-(--rx-dur) lg:hidden", drawer ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <aside
        id="app-sidebar"
        aria-label="Sidebar"
        inert={!(open || drawer) || undefined}
        className={cn(
          "z-50 shrink-0 overflow-hidden border-border bg-surface",
          "transition-[width,translate,visibility] duration-(--rx-dur-slow) ease-rx motion-reduce:transition-none",
          // Drawer below lg, an inline column from lg.
          "fixed inset-y-0 left-0 w-(--rx-sidebar-w) border-r max-lg:shadow-lg",
          // Closed drawer: off screen and hidden (visibility switches after the slide).
          drawer ? "translate-x-0" : "max-lg:invisible max-lg:-translate-x-full",
          "lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 lg:shadow-none",
          open ? "lg:w-(--rx-sidebar-w)" : "lg:w-0 lg:border-r-0",
        )}
      >
        <div className="flex h-full w-(--rx-sidebar-w) flex-col">
          <div className={cn("flex h-(--rx-toolbar-h) shrink-0 items-center px-lg", mac && DRAG_REGION)} style={mac ? TRAFFIC_LIGHTS_INSET : undefined}>
            <Link href="/" className="rounded-xs" onClick={onClose}>
              <Logo size="sm" />
            </Link>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Suspense fallback={null}>
              <SidebarNav onNavigate={onClose} />
            </Suspense>
          </div>
        </div>
      </aside>
    </>
  );
}

// ---- Toolbar -------------------------------------------------------------

function Toolbar({ sidebarOpen, onToggleSidebar }: { sidebarOpen: boolean; onToggleSidebar: () => void }) {
  const path = usePathname();
  const projectId = path.match(/^\/p\/([^/]+)/)?.[1];
  const project = useStore((s) => s.projects.find((p) => p.id === projectId));
  const crumb = project ? { href: `/p/${project.id}`, label: project.name } : path.startsWith("/settings") ? { href: "/settings", label: "Settings" } : path === "/new" ? { href: "/new", label: "New project" } : { href: "/", label: "Projects" };
  const mac = useTrafficLights();
  const desktop = useMedia(DESKTOP);
  // The traffic lights sit over the sidebar while it's an open column, else over the toolbar.
  const inset = mac && !(desktop && sidebarOpen);
  return (
    <header
      className={cn("sticky top-0 z-30 flex h-(--rx-toolbar-h) shrink-0 items-center gap-sm border-b border-border bg-bg/95 px-lg backdrop-blur-sm", mac && DRAG_REGION)}
      style={inset ? TRAFFIC_LIGHTS_INSET : undefined}
    >
      {/* Leading (navigation) items */}
      <SidebarToggle open={sidebarOpen} onToggle={onToggleSidebar} />
      {!sidebarOpen ? (
        <Link href="/" className="rounded-xs max-lg:hidden">
          <Logo size="sm" />
        </Link>
      ) : null}
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-sm text-subheadline">
        {project ? (
          <>
            <Link href="/" className="shrink-0 rounded-xs text-muted transition-colors duration-(--rx-dur) hover:text-text">
              Projects
            </Link>
            <span aria-hidden="true" className="text-subtle">
              /
            </span>
          </>
        ) : null}
        <Link href={crumb.href} aria-current="page" className="truncate rounded-xs font-semibold text-text">
          {crumb.label}
        </Link>
      </nav>
      {/* Trailing items: the primary action, commands. */}
      <div className="ml-auto flex items-center gap-sm">
        {path === "/" ? (
          <ButtonLink href="/new" data-cmd="new-project" icon={<Plus aria-hidden="true" weight="bold" className="size-3.5" />}>
            New project
          </ButtonLink>
        ) : null}
        <CommandButton />
      </div>
    </header>
  );
}

function AppShell({ children }: { children: ReactNode }) {
  const sidebar = useLayout((s) => s.sidebar);
  const drawer = useLayout((s) => s.drawer);
  const toggle = useLayout((s) => s.toggle);
  const path = usePathname();
  // A new page closes the drawer.
  useEffect(() => toggle("drawer", false), [path, toggle]);
  const onToggle = () => {
    if (window.matchMedia(DESKTOP).matches) toggle("sidebar");
    else toggle("drawer");
  };
  return (
    <div className="flex min-h-dvh min-w-(--rx-window-min-w)">
      <Sidebar open={sidebar} drawer={drawer} onClose={() => toggle("drawer", false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Toolbar sidebarOpen={sidebar} onToggleSidebar={onToggle} />
        <main id="main" className="min-w-0 flex-1">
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
export function clickTarget(name: string) {
  const el = target(name);
  if (!el) return false;
  if (el instanceof HTMLInputElement) el.focus();
  else el.click();
  return true;
}

function AppCommands() {
  const router = useRouter();
  const path = usePathname();
  const cli = useStore((s) => s.cli);
  const layout = useLayout();
  const setMenu = useCommandRegistry((s) => s.setOpen);
  const showHelp = useHelpDialog((s) => s.show);
  useShortcuts();

  const workspace = isWorkspace(path);
  const shell = hasShell(path);
  const desktop = () => window.matchMedia(DESKTOP).matches;
  const mirror = (id: string, menu: Command["menu"], label: string, name: string, keys?: Command["keys"]): Command => ({ id, menu, label, keys, run: () => void clickTarget(name), when: () => !!target(name) });

  const connected: Command[] = cli
    ? [
        { id: "app.settings", menu: "Replix", label: "Settings…", keys: { key: ",", mod: true }, global: true, run: () => router.push("/settings?tab=general") },
        { id: "file.new-project", menu: "File", label: "New Project", keys: { key: "n", mod: true, alt: true }, global: true, run: () => router.push("/new") },
        mirror("file.new-demo", "File", "New Demo", "new-demo"),
        { id: "file.close", menu: "File", label: "Close", keys: { key: "w", mod: true, alt: true }, global: true, when: () => path !== "/", run: () => router.push(workspace ? `/p/${path.split("/")[2]}` : "/") },
        mirror("edit.find", "Edit", "Find Projects", "search", { key: "f", mod: true }),
        {
          id: "view.sidebar",
          menu: "View",
          label: workspace ? (layout.chat ? "Hide Chat" : "Show Chat") : layout.sidebar ? "Hide Sidebar" : "Show Sidebar",
          keys: sidebarKeys,
          global: true,
          when: () => workspace || shell,
          run: () => (workspace ? layout.toggle("chat") : desktop() ? layout.toggle("sidebar") : layout.toggle("drawer")),
        },
        { id: "view.inspector", menu: "View", label: layout.inspector ? "Hide Tools" : "Show Tools", keys: { key: "i", mod: true, ctrl: true }, global: true, when: () => !!document.querySelector("[data-inspector]"), run: () => layout.toggle("inspector") },
        mirror("video.play", "Video", "Play/Pause", "play"),
        mirror("video.add-scene", "Video", "Add a Scene…", "add-scene"),
        mirror("video.create", "Video", "Create Demo Video", "create-video", { key: "Enter", mod: true }),
        mirror("video.update", "Video", "Update Video", "update-video"),
        mirror("video.download", "Video", "Download", "download"),
        mirror("video.share", "Video", "Share a Link…", "share-link"),
        { id: "go.active", menu: "Go", label: "Projects", run: () => router.push("/") },
        { id: "go.archived", menu: "Go", label: "Archived Projects", run: () => router.push("/?view=archived") },
        { id: "go.claude", menu: "Go", label: "Claude Code", run: () => router.push("/settings?tab=claude") },
        { id: "help.help", menu: "Help", label: "Replix Help", keys: { key: "/", mod: true, shift: true }, global: true, run: showHelp },
      ]
    : [];
  const always: Command[] = [
    { id: "view.commands", menu: "View", label: "Commands…", keys: commandKeys, global: true, run: () => setMenu(!useCommandRegistry.getState().open) },
    ...(import.meta.env.DEV
      ? [{ id: "view.rhythm", menu: "View" as const, label: "Text Rhythm Grid", keys: { key: "l", mod: true, alt: true }, global: true, checked: layout.rhythm, run: () => layout.toggle("rhythm") }]
      : []),
  ];
  useCommands("app", [...always, ...connected]);
  return null;
}

// ---- Debug: text rhythm --------------------------------------------------

/**
 * Development helper (View > Text Rhythm Grid, ⌥⌘L): a 22px grid over the
 * page, the Body line height, with a 220px ruler (10 lines of Body).
 */
function RhythmOverlay() {
  const on = useLayout((s) => s.rhythm);
  if (!on) return null;
  return (
    <div aria-hidden="true" data-rhythm className="pointer-events-none fixed inset-0 z-[70]">
      <div className="absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_21px,rgb(255_0_128/0.28)_21px,rgb(255_0_128/0.28)_22px)]" />
      <div className="absolute right-lg top-lg flex h-[220px] w-2xs flex-col justify-between bg-[rgb(255_0_128/0.6)]" />
      <p className="absolute right-2xl top-lg rounded-xs bg-bg px-sm py-2xs font-mono text-footnote text-text">Body 15/22 · 10 lines = 220px</p>
    </div>
  );
}

// ---- Frame ---------------------------------------------------------------

/** Wraps every page (app/layout.tsx). */
export function AppFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const cli = useStore((s) => s.cli);
  const apple = typeof window !== "undefined" && isApple();
  const mac = useTrafficLights();
  useEffect(() => {
    document.documentElement.dataset.platform = apple ? "apple" : "other";
  }, [apple]);
  useEffect(() => {
    api.app?.info().then((i) => useTrafficLights.setState(i.platform === "darwin", true), () => {});
  }, []);
  return (
    <>
      <AppCommands />
      {/* Onboarding and setup have no toolbar: a strip along the top moves the window. */}
      {mac && isOpenRoute(path) ? <div aria-hidden="true" className="fixed inset-x-0 top-0 z-50 h-7 [-webkit-app-region:drag]" /> : null}
      {hasShell(path) && cli ? <AppShell>{children}</AppShell> : <main id="main">{children}</main>}
      <CommandMenu />
      <HelpDialogHost />
      <RhythmOverlay />
    </>
  );
}
