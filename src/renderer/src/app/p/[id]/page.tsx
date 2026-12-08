import { navigate } from "@/router/navigation";
import { Plus } from "@phosphor-icons/react/ssr";
import type { Demo, Project } from "@shared/types";
import { tildePath } from "@/lib/tilde-path";
import { formatTime, useStore } from "@/lib/store";
import { useDocumentTitle } from "@/lib/use-document-title";
import { WithProject } from "@/components/app/page-state";
import { ItemMenu } from "@/components/app/item-menus";
import { styleOf } from "@/components/workspace/style-picker";
import { Thumb } from "@/components/projects/thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/chip";

// Project home: every demo made from the folder.

const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

function DemoCard({ demo }: { demo: Demo }) {
  const latest = demo.versions.at(-1);
  const mine = useStore((s) => s.userStyles);
  return (
    <div className="group relative">
      <a href={`#/p/${demo.projectId}/d/${demo.id}`} className="block rounded-lg">
        <Card padding="none" interactive className="overflow-hidden">
          <div className="bg-surface-muted p-lg">
            <Thumb src={latest?.thumb} className="shadow-sm transition-transform duration-(--rx-dur-slow) ease-rx group-hover:scale-[1.02]" />
          </div>
          <div className="flex flex-col gap-2xs p-lg">
            <div className="flex items-center gap-sm">
              <h3 className="min-w-0 truncate text-body font-semibold">{demo.name}</h3>
              {latest ? <Tag tone="accent">v{latest.number}</Tag> : <Tag>Draft</Tag>}
              <Tag>{styleOf(demo.style, mine).short}</Tag>
            </div>
            <p className="tabular flex justify-between gap-md text-subheadline text-muted">
              <span className="font-mono text-footnote leading-5">{latest ? `${formatTime(latest.duration)} · ${latest.options.format}` : demo.options.format}</span>
              <span>Updated {day.format(demo.updatedAt)}</span>
            </p>
          </div>
        </Card>
      </a>
      <div className="absolute right-md top-md">
        <ItemMenu demo={demo} />
      </div>
    </div>
  );
}

function ProjectHome({ project }: { project: Project }) {
  const createDemo = useStore((s) => s.createDemo);
  const all = useStore((s) => s.demos);
  const demos = all.filter((d) => d.projectId === project.id).sort((a, b) => b.updatedAt - a.updatedAt);
  useDocumentTitle(project.name);

  return (
    <div className="mx-auto max-w-(--rx-content-w) p-lg">
      <div className="flex items-start gap-lg">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-md">
            <h1 className="truncate text-large-title tracking-tight">{project.name}</h1>
            {project.archived ? <Tag>Archived</Tag> : null}
          </div>
          <p className="mt-2xs truncate font-mono text-subheadline text-muted">{tildePath(project.folder)}</p>
        </div>
        <ItemMenu project={project} onDeleted={() => navigate("/")} />
      </div>

      <section aria-labelledby="demos-title" className="mt-3xl">
        <div className="flex items-center justify-between gap-md">
          <h2 id="demos-title" className="text-title3 font-semibold">
            Demos
          </h2>
          <Button data-cmd="new-demo" icon={<Plus aria-hidden="true" weight="bold" className="size-4" />} onClick={() => navigate(`/p/${project.id}/d/${createDemo(project.id)}`)}>
            New demo
          </Button>
        </div>
        {demos.length ? (
          <ul className="mt-xl grid gap-xl sm:grid-cols-2 lg:grid-cols-3">
            {demos.map((d) => (
              <li key={d.id}>
                <DemoCard demo={d} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-xl rounded-lg border border-dashed border-border-strong px-2xl py-5xl text-center text-muted">No demos yet. Start one and describe the video you want.</p>
        )}
      </section>
    </div>
  );
}

export default function ProjectPage() {
  return <WithProject>{(project) => <ProjectHome project={project} />}</WithProject>;
}
