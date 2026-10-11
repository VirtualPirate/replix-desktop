// Stand-in for next/navigation: a hash router (`#/p/abc/d/xyz?tab=general`).
// The hash keeps back/forward working and loads fine from file:// in production.
import { useMemo, useSyncExternalStore } from "react";

/** The current path including any ?query, e.g. "/settings?tab=claude". */
const read = () => {
  const h = location.hash.slice(1);
  return h.startsWith("/") ? h : "/";
};

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

export function navigate(to: string, replace = false) {
  if (to === read()) return;
  if (replace) location.replace(`#${to}`);
  else location.hash = to;
}

export const useLocation = () => useSyncExternalStore(subscribe, read);

export const usePathname = () => useLocation().split("?")[0];

const router = {
  push: (to: string) => navigate(to),
  replace: (to: string) => navigate(to, true),
  back: () => history.back(),
  refresh: () => {},
  prefetch: () => {},
};
export const useRouter = () => router;

/** Route params for /p/:id and /p/:id/d/:demoId. */
export function useParams<T extends Record<string, string>>(): T {
  const p = usePathname();
  return useMemo(() => {
    const m = p.match(/^\/p\/([^/]+)(?:\/d\/([^/]+))?/);
    return (m ? { id: m[1], ...(m[2] ? { demoId: m[2] } : {}) } : {}) as T;
  }, [p]);
}

export function useSearchParams() {
  const q = useLocation().split("?")[1] ?? "";
  return useMemo(() => new URLSearchParams(q), [q]);
}

export const redirect = (to: string) => navigate(to, true);

/** Unknown routes render the not-found page. */
export const notFound = () => navigate("/404", true);
