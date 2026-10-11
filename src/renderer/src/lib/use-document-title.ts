import { useEffect } from "react";

/**
 * Title for pages whose name comes from client data (a project, a demo).
 * Static pages use Next metadata instead; this matches its "%s · Replix".
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · Replix`;
  }, [title]);
}
