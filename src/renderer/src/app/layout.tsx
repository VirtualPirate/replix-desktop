// The root layout plus the route table the hash router renders. Static pages
// get their title here; pages named after data (a project, a demo) set their
// own with useDocumentTitle.
import { createElement, useEffect, useLayoutEffect, type ComponentType, type MouseEvent } from "react";
import { VERIFY_EMAIL_TO_DOWNLOAD } from "@shared/options";
import { useLocation, usePathname } from "@/router/navigation";
import { focusMain } from "@/lib/focus";
import { MotionProvider } from "@/components/motion-provider";
import { AppFrame } from "@/components/app/app-shell";
import { SetupGate } from "@/components/app/setup-gate";
import { Gone } from "@/components/app/gone";
import { UpdateBanner } from "@/components/app/update-banner";
import { ToastHost } from "@/components/ui/toast";
import Home from "./projects-home";
import MusicPage from "./music/page";
import NewProject from "./new/page";
import ProjectPage from "./p/[id]/page";
import Workspace from "./p/[id]/d/[demoId]/page";
import Settings from "./settings/page";
import AccountPage from "./settings/account/page";
import { SetupScreen } from "./setup/setup-screen";
import { WelcomeScreen } from "./welcome/welcome-screen";

const routes: [RegExp, ComponentType, string?][] = [
  [/^\/$/, Home, "Projects"],
  [/^\/new$/, NewProject, "New project"],
  [/^\/music$/, MusicPage, "Music"],
  [/^\/settings$/, Settings, "Settings"],
  ...(VERIFY_EMAIL_TO_DOWNLOAD ? [[/^\/settings\/account$/, AccountPage, "Account"] as [RegExp, ComponentType, string]] : []),
  [/^\/setup$/, SetupScreen, "Connect an agent"],
  [/^\/welcome$/, WelcomeScreen, "Welcome"],
  [/^\/p\/[^/]+$/, ProjectPage],
  [/^\/p\/[^/]+\/d\/[^/]+$/, Workspace],
];

const NotFound = () => <Gone title="This page doesn't exist" />;

// The hash is the route, so the skip link focuses <main> instead of following #main.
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
        <UpdateBanner />
        <ToastHost />
      </MotionProvider>
    </>
  );
}
