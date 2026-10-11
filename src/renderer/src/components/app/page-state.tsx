import { useParams } from "@/router/navigation";
import type { ReactNode } from "react";
import { useProject, useStore, useWorkspace, type Workspace } from "@/lib/store";
import type { ProjectRecord } from "@shared/types";
import { Gone } from "./gone";

// Loads the project (and demo) for /p/[id] pages and handles the loading
// and not-found states in one place.

function Loading() {
  return (
    <div className="mx-auto max-w-(--rx-content-w) p-lg" aria-busy="true">
      <div className="shimmer h-8 w-64 rounded-pill" />
      <div className="shimmer mt-2xl h-40 rounded-lg" />
    </div>
  );
}

export function WithProject({ children }: { children: (project: ProjectRecord) => ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const hydrated = useStore((s) => s.hydrated);
  const project = useProject(id);
  if (!hydrated) return <Loading />;
  if (!project) return <Gone />;
  return <>{children(project)}</>;
}

export function WithDemo({ children }: { children: (workspace: Workspace) => ReactNode }) {
  const { id, demoId } = useParams<{ id: string; demoId: string }>();
  const hydrated = useStore((s) => s.hydrated);
  const project = useProject(id);
  const workspace = useWorkspace(demoId);
  if (!hydrated) return <Loading />;
  if (!project) return <Gone />;
  if (!workspace || workspace.projectId !== id) return <Gone title="This demo doesn't exist anymore" href={`/p/${id}`} action={`Back to ${project.name}`} />;
  return <>{children(workspace)}</>;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-lg">
      <div className="min-w-0">
        <h1 className="text-large-title font-semibold tracking-tight text-text">{title}</h1>
        {description ? <p className="mt-xs max-w-[60ch] text-body text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-sm">{actions}</div> : null}
    </div>
  );
}
