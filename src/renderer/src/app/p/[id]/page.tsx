import Link from "@/router/link";
import { useRouter } from "@/router/navigation";
import { Plus } from "@phosphor-icons/react/ssr";
import { latestVersion, sourceLabel, useStore } from "@/lib/store";
import type { Demo, ProjectRecord } from "@shared/types";
import { formatTime, totalDuration } from "@/lib/storyboard";
import { useDocumentTitle } from "@/lib/use-document-title";
import { WithProject } from "@/components/app/page-state";
import { DemoMenu, ProjectMenu } from "@/components/app/item-menus";
import { ViewThumb } from "@/components/views/view-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/chip";

// Project home: every demo made from the product.

const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const phaseLabel: Record<Demo["phase"], string> = {
  understanding: "Understanding",
  login: "Understanding",
  brief: "Draft",
  storyboard: "Storyboard",
  creating: "Creating",
  done: "Ready",
};

function DemoCard({ demo, project }: { demo: Demo; project: ProjectRecord }) {
  const loadVersion = useStore((s) => s.loadVersion);
  const latest = latestVersion(demo);
  const scenes = latest?.scenes ?? demo.scenes;
  // The newest rendered video, else the first scene's screen, else the product's first screen.
  const views = project.analysis?.views ?? [];
  const thumb = [...demo.versions].sort((a, b) => b.number - a.number).find((v) => v.thumb)?.thumb ?? (views.find((v) => v.id === scenes[0]?.screen) ?? views[0])?.image;
  return (
    <div className="group relative">
      <Link
        href={`/p/${demo.projectId}/d/${demo.id}`}
        onClick={() => {
          // Always open on the newest version.
          if (latest && demo.version !== latest.number && demo.phase !== "creating") loadVersion(demo.id, latest.number);
        }}
        className="block rounded-lg"
      >
        <Card padding="none" interactive className="overflow-hidden">
          <div className="bg-surface-muted p-lg">
            <ViewThumb src={thumb} className="shadow-sm transition-transform duration-(--rx-dur-slow) ease-rx group-hover:scale-[1.02]" />
          </div>
          <div className="flex flex-col gap-2xs p-lg">
            <div className="flex items-center gap-sm">
              <h3 className="min-w-0 truncate text-body font-semibold">{demo.name}</h3>
              {latest ? <Tag tone="accent">v{latest.number}</Tag> : <Tag>{phaseLabel[demo.phase]}</Tag>}
            </div>
            <p className="tabular flex justify-between gap-md text-subheadline text-muted">
              <span className="font-mono text-footnote leading-5">
                {scenes.length ? `${formatTime(totalDuration(scenes))} · ` : ""}
                {demo.brief.format}
              </span>
              <span>Updated {day.format(demo.updatedAt)}</span>
            </p>
          </div>
        </Card>
      </Link>
      <div className="absolute right-md top-md">
        <DemoMenu demo={demo} />
      </div>
    </div>
  );
}

function ProjectHome({ project }: { project: ProjectRecord }) {
  const router = useRouter();
  const createDemo = useStore((s) => s.createDemo);
  const all = useStore((s) => s.demos);
  const demos = all.filter((d) => d.projectId === project.id).sort((a, b) => b.updatedAt - a.updatedAt);
  useDocumentTitle(project.name);
  const a = project.analysis;

  return (
    <div className="mx-auto max-w-(--rx-content-w) p-lg">
      <div className="flex items-start gap-lg">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-md">
            <h1 className="truncate text-large-title tracking-tight">{project.name}</h1>
            {project.archived ? <Tag>Archived</Tag> : null}
          </div>
          <p className="mt-2xs truncate font-mono text-subheadline text-muted">{sourceLabel(project)}</p>
          {a ? null : <p className="mt-md text-subheadline text-muted">Replix is still reading your code…</p>}
        </div>
        <ProjectMenu project={project} onDeleted={() => router.push("/")} />
      </div>

      <section aria-labelledby="demos-title" className="mt-3xl">
        <div className="flex items-center justify-between gap-md">
          <h2 id="demos-title" className="text-title3 font-semibold">
            Demos
          </h2>
          <Button
            data-cmd="new-demo"
            disabled={!a}
            title={a ? undefined : "Available once Replix understands your product"}
            icon={<Plus aria-hidden="true" weight="bold" className="size-4" />}
            onClick={() => router.push(`/p/${project.id}/d/${createDemo(project.id)}`)}
          >
            New demo
          </Button>
        </div>
        {demos.length ? (
          <ul className="mt-xl grid gap-xl sm:grid-cols-2 lg:grid-cols-3">
            {demos.map((d) => (
              <li key={d.id}>
                <DemoCard demo={d} project={project} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-xl rounded-lg border border-dashed border-border-strong px-2xl py-5xl text-center text-muted">No demos yet. Start one and Replix plans it with you.</p>
        )}
      </section>

    </div>
  );
}

export default function ProjectPage() {
  return <WithProject>{(project) => <ProjectHome project={project} />}</WithProject>;
}
