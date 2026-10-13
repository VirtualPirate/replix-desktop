import { useEffect } from "react";

/**
 * Title for pages whose name comes from data (a project, a demo). Static
 * pages get theirs from the route table in app/layout.tsx.
 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · Replix`;
  }, [title]);
}
