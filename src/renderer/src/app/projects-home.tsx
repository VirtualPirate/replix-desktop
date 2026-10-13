import { useState } from "react";
import { useSearchParams } from "@/router/navigation";
import { Archive, MagnifyingGlass, Plus } from "@phosphor-icons/react/ssr";
import { tildePath } from "@/lib/claude-code";
import { useStore } from "@/lib/store";
import { useDocumentTitle } from "@/lib/use-document-title";
import type { Demo, Project } from "@shared/types";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Thumb } from "@/components/projects/thumb";
import { ItemMenu } from "@/components/app/item-menus";

type Sort = "updated" | "name";

const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Every card in the grid has the same shape: the cell (`@container`) is what
// --rx-project-card-h measures its width from.

/** First card in the Active grid: a dashed outline the size of a project card. */
function NewProjectCard() {
  return (
    <a
      href="#/new"
      className="flex h-(--rx-project-card-h) w-full flex-col items-center justify-center gap-sm rounded-lg border-[1.5px] border-dashed border-border-strong text-callout font-medium text-text transition-[background-color,border-color] duration-(--rx-dur-fade) hover:border-selected-border hover:bg-selected-fill"
    >
      <Plus aria-hidden="true" weight="bold" className="size-6 text-accent" />
      New project
    </a>
  );
}

function ProjectCard({ project, demos }: { project: Project; demos: Demo[] }) {
  // The newest version of any of its demos, else a shimmer.
  const thumb = demos.flatMap((d) => d.versions.at(-1) ?? []).sort((a, b) => b.createdAt - a.createdAt)[0]?.thumb;
  return (
    <div className="group relative">
      <a href={`#/p/${project.id}`} className="block rounded-lg">
        <Card padding="none" interactive className="flex h-(--rx-project-card-h) w-full flex-col overflow-hidden">
          <div className="bg-surface-muted p-xl">
            <Thumb src={thumb} className="shadow-sm transition-transform duration-(--rx-dur-slow) ease-rx group-hover:scale-[1.02]" />
          </div>
          <div className="min-w-0 flex-1 p-xl pb-lg">
            <h2 className="truncate text-title3 font-semibold text-text">{project.name}</h2>
            <p className="truncate font-mono text-subheadline text-muted">{tildePath(project.folder)}</p>
          </div>
          <div className="flex items-center justify-between border-t border-border px-xl py-md text-subheadline text-muted">
            <span className="font-medium text-text">{plural(demos.length, "demo")}</span>
            <span>Updated {day.format(project.updatedAt)}</span>
          </div>
        </Card>
      </a>
      <div className="absolute right-md top-md">
        <ItemMenu project={project} />
      </div>
    </div>
  );
}

export default function ProjectsHome() {
  const projects = useStore((s) => s.projects);
  const demos = useStore((s) => s.demos);
  // The sidebar picks the view: Projects > Active (/) or Archived (/?view=archived).
  const tab = useSearchParams().get("view") === "archived" ? "archived" : "active";
  useDocumentTitle(tab === "archived" ? "Archived" : "Projects");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("updated");

  // Nobody gets here before setup: SetupGate (root layout) sends them to onboarding or /setup.
  const q = query.trim().toLowerCase();
  const inTab = projects.filter((p) => p.archived === (tab === "archived"));
  const shown = inTab
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.folder.toLowerCase().includes(q))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt));
  // "+ New project" leads the Active grid, whatever the sort; hidden while searching.
  const showNew = tab === "active" && !q;

  return (
    <div className="mx-auto max-w-(--rx-content-w) p-lg">
      <div className="flex flex-wrap items-center gap-sm">
        <h1 className="mr-auto text-large-title tracking-tight">{tab === "archived" ? "Archived" : "Projects"}</h1>
        <Input
          type="search"
          name="search"
          data-cmd="search"
          aria-label="Search projects"
          placeholder="Search projects"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leading={<MagnifyingGlass aria-hidden="true" weight="bold" className="size-4" />}
          className="w-60 max-sm:w-full"
        />
        <label htmlFor="sort" className="sr-only">
          Sort
        </label>
        <Select id="sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="w-44 max-sm:w-full">
          <option value="updated">Recently updated</option>
          <option value="name">Name A–Z</option>
        </Select>
      </div>

      <section aria-label={tab === "archived" ? "Archived projects" : "Active projects"} className="mt-2xl">
        {showNew || shown.length ? (
          <ul className="grid gap-xl sm:grid-cols-2 lg:grid-cols-3">
            {showNew ? (
              <li className="@container">
                <NewProjectCard />
              </li>
            ) : null}
            {shown.map((p) => (
              <li key={p.id} className="@container">
                <ProjectCard project={p} demos={demos.filter((d) => d.projectId === p.id)} />
              </li>
            ))}
          </ul>
        ) : q ? (
          <p className="py-7xl text-center text-muted">No projects match &ldquo;{query.trim()}&rdquo;</p>
        ) : (
          <div className="flex flex-col items-center gap-md py-7xl text-center text-muted">
            <Archive aria-hidden="true" weight="duotone" className="size-8 text-subtle" />
            No archived projects
          </div>
        )}
      </section>
    </div>
  );
}
