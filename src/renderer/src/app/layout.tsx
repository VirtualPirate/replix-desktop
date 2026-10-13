// The root layout plus the route table the hash router renders. Static pages
// get their title here; pages named after data (a project, a demo) set their
// own with useDocumentTitle.
import { createElement, useEffect, useLayoutEffect, type ComponentType, type MouseEvent } from "react";
import { useLocation, usePathname } from "@/router/navigation";
import { MotionProvider } from "@/components/motion-provider";
import { AppFrame } from "@/components/app/app-shell";
import { SetupGate } from "@/components/app/setup-gate";
import { Gone } from "@/components/app/gone";
import { ToastHost } from "@/components/ui/toast";
import Home from "./projects-home";
import NewProject from "./new/page";
import ProjectPage from "./p/[id]/page";
import Workspace from "./p/[id]/d/[demoId]/page";
import Settings from "./settings/page";
import { SetupScreen } from "./setup/setup-screen";
import { WelcomeScreen } from "./welcome/welcome-screen";

const routes: [RegExp, ComponentType, string?][] = [
  [/^\/$/, Home, "Projects"],
  [/^\/new$/, NewProject, "New project"],
  [/^\/settings$/, Settings, "Settings"],
  [/^\/setup$/, SetupScreen, "Connect Claude Code"],
  [/^\/welcome$/, WelcomeScreen, "Welcome"],
  [/^\/p\/[^/]+$/, ProjectPage],
  [/^\/p\/[^/]+\/d\/[^/]+$/, Workspace],
];

const NotFound = () => <Gone title="This page doesn't exist" />;

// The hash is the route, so the skip link focuses <main> instead of following #main.
const focusMain = () => {
  const main = document.getElementById("main");
  main?.setAttribute("tabindex", "-1");
  main?.focus({ preventScroll: true });
};
const skipToMain = (e: MouseEvent) => {
  e.preventDefault();
  focusMain();
};

export default function RootLayout() {
  const path = usePathname();
  const location = useLocation();
  const [, page, title] = routes.find(([re]) => re.test(path)) ?? [null, NotFound];
  // Layout effect: runs before the page's own useDocumentTitle.
  useLayoutEffect(() => {
    document.title = title ? `${title} · Replix` : "Replix";
  }, [title, path]);
  // A new page: focus starts at its content, as after a page load (the control that navigated belongs to the old one).
  useEffect(focusMain, [location]); // the query too: Active ↔ Archived is the same path

  return (
    <>
      <a href="#main" className="skip-link" onClick={skipToMain}>
        Skip to content
      </a>
      <MotionProvider>
        <AppFrame>
          {/* Keyed by path: a new route (or another project) mounts fresh. */}
          <SetupGate>{createElement(page, { key: path })}</SetupGate>
        </AppFrame>
        <ToastHost />
      </MotionProvider>
    </>
  );
}
