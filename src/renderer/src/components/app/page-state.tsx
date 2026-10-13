import { useParams } from "@/router/navigation";
import type { ReactNode } from "react";
import { useDemo, useProject } from "@/lib/store";
import type { Demo, Project } from "@shared/types";
import { Gone } from "./gone";

// Loads the project (and demo) for /p/[id] pages and handles the not-found
// states in one place. SetupGate renders pages only once the store is loaded.

export function WithProject({ children }: { children: (project: Project) => ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const project = useProject(id);
  if (!project) return <Gone />;
  return <>{children(project)}</>;
}

export function WithDemo({ children }: { children: (project: Project, demo: Demo) => ReactNode }) {
  const { id, demoId } = useParams<{ id: string; demoId: string }>();
  const project = useProject(id);
  const demo = useDemo(demoId);
  if (!project) return <Gone />;
  if (!demo || demo.projectId !== id) return <Gone title="This demo doesn't exist anymore" href={`/p/${id}`} action={`Back to ${project.name}`} />;
  return <>{children(project, demo)}</>;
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
