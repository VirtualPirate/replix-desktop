// The root layout (was Next's app/layout.tsx) plus the route table the hash
// router renders. Titles are what Next metadata gave each static page; pages
// named after data (a project, a demo) set their own with useDocumentTitle.
import { createElement, useLayoutEffect, type ComponentType, type MouseEvent } from "react";
import { usePathname } from "@/router/navigation";
import { MotionProvider } from "@/components/motion-provider";
import { AppFrame } from "@/components/app/app-shell";
import { SetupGate } from "@/components/app/setup-gate";
import { ToastHost } from "@/components/ui/toast";
import Home from "./page";
import NewProject from "./new/page";
import ProjectPage from "./p/[id]/page";
import Workspace from "./p/[id]/d/[demoId]/page";
import Settings from "./settings/page";
import Setup from "./setup/page";
import Welcome from "./welcome/page";
import NotFound from "./not-found";

const routes: [RegExp, ComponentType, string?][] = [
  [/^\/$/, Home, "Projects"],
  [/^\/new$/, NewProject, "New project"],
  [/^\/settings$/, Settings, "Settings"],
  [/^\/setup$/, Setup, "Connect Claude Code"],
  [/^\/welcome$/, Welcome, "Welcome"],
  [/^\/p\/[^/]+$/, ProjectPage],
  [/^\/p\/[^/]+\/d\/[^/]+$/, Workspace],
];

// The hash is the route, so the skip link focuses <main> instead of following #main.
const skipToMain = (e: MouseEvent) => {
  e.preventDefault();
  const main = document.getElementById("main");
  main?.setAttribute("tabindex", "-1");
  main?.focus();
};

export default function RootLayout() {
  const path = usePathname();
  const [, page, title] = routes.find(([re]) => re.test(path)) ?? [null, NotFound];
  // Layout effect: runs before the page's own useDocumentTitle.
  useLayoutEffect(() => {
    document.title = title ? `${title} · Replix` : "Replix";
  }, [title, path]);

  return (
    <>
      <a href="#main" className="skip-link" onClick={skipToMain}>
        Skip to content
      </a>
      <MotionProvider>
        <AppFrame>
          {/* Keyed by path: a new route (or another project) mounts fresh, like Next's segments. */}
          <SetupGate>{createElement(page, { key: path })}</SetupGate>
        </AppFrame>
        <ToastHost />
      </MotionProvider>
    </>
  );
}
