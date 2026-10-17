import { useEffect, type ReactNode } from "react";
import { navigate, usePathname } from "@/router/navigation";
import { hasAgent, hasSeenOnboarding, useStore } from "@/lib/store";

// The one place that decides who may see app pages. There are no accounts on
// desktop: app pages need an agent connected (Claude Code or Codex). First launch goes to
// onboarding, then to /setup. Onboarding and setup stay open.

const OPEN = ["/welcome", "/setup"];
export const isOpenRoute = (path: string) => OPEN.includes(path);

export function SetupGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const hydrated = useStore((s) => s.hydrated);
  const agent = useStore(hasAgent);
  const open = isOpenRoute(path);

  useEffect(() => {
    if (hydrated && !agent && !open) navigate(hasSeenOnboarding() ? "/setup" : "/welcome", true);
  }, [hydrated, agent, open]);

  if (open || (hydrated && agent)) return <>{children}</>;
  return (
    <div className="mx-auto max-w-(--rx-content-w) p-lg" aria-busy="true">
      <div className="shimmer h-8 w-48 rounded-pill" />
    </div>
  );
}
