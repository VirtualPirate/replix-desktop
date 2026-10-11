import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "@/router/navigation";
import { hasSeenOnboarding, useStore } from "@/lib/store";

// The one place that decides who may see app pages. There are no accounts on
// desktop: app pages need Claude Code connected. First launch goes to
// onboarding, then to /setup. Onboarding and setup stay open.

const OPEN = ["/welcome", "/setup"];
export const isOpenRoute = (path: string) => OPEN.includes(path);

export function SetupGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const hydrated = useStore((s) => s.hydrated);
  const cli = useStore((s) => s.cli);
  const open = isOpenRoute(path);

  useEffect(() => {
    if (hydrated && !cli && !open) router.replace(hasSeenOnboarding() ? "/setup" : "/welcome");
  }, [hydrated, cli, open, router]);

  if (open || (hydrated && cli)) return <>{children}</>;
  return (
    <div className="mx-auto max-w-(--rx-content-w) p-lg" aria-busy="true">
      <div className="shimmer h-8 w-48 rounded-pill" />
    </div>
  );
}
