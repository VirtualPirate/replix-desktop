import { memo, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarBlank,
  ChartBar,
  ChatCircle,
  CheckCircle,
  Circle,
  House,
  Kanban,
  ListChecks,
  MagnifyingGlass,
  Paperclip,
  Plus,
  UsersThree,
} from "@phosphor-icons/react/ssr";
import type { MockKind } from "@/lib/taskly";
import { cn } from "@/components/ui/cn";

// MOCK (phase 1): Taskly UI, drawn at a fixed 1280×720 "design size" and scaled to fit.
// `kind` is a view id (ProductView.id); the mock views use MockKind ids.
// Real content so thumbnails and the preview read like a product.
// Every clickable element carries `data-target` (ids in lib/taskly.ts), so
// the preview can point the cursor and highlight at real bounds.

export const STAGE_W = 1280;
export const STAGE_H = 720;

const people: Record<string, string> = { PK: "Priya Kapoor", MR: "Marco Ruiz", JL: "Jin Lee", AO: "Ada Okafor", SB: "Sam Berg" };

function Avatar({ initials, size = "md", tone = "neutral" }: { initials: string; size?: "sm" | "md"; tone?: "neutral" | "accent" }) {
  return (
    <span
      title={people[initials]}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-pill border-2 border-surface font-semibold",
        size === "sm" ? "size-6 text-xs" : "size-8 text-xs",
        tone === "accent" ? "bg-product-soft text-product-ink" : "bg-surface-sunken text-muted",
      )}
    >
      {initials}
    </span>
  );
}

function Avatars({ list }: { list: string[] }) {
  return (
    <span className="flex -space-x-2">
      {list.map((i, k) => (
        <Avatar key={i} initials={i} size="sm" tone={k === 0 ? "accent" : "neutral"} />
      ))}
    </span>
  );
}

function Status({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "danger" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-pill px-2.5 text-xs font-medium",
        tone === "neutral" && "bg-surface-muted text-muted",
        tone === "accent" && "bg-product-soft text-product-ink",
        tone === "danger" && "bg-danger-soft text-danger",
      )}
    >
      {children}
    </span>
  );
}

const nav = [
  { key: "home", label: "Home", icon: House },
  { key: "tasks", label: "My tasks", icon: ListChecks },
  { key: "projects", label: "Projects", icon: Kanban },
  { key: "timeline", label: "Timeline", icon: CalendarBlank },
  { key: "reports", label: "Reports", icon: ChartBar },
  { key: "team", label: "Team", icon: UsersThree },
] as const;

function Shell({ active, title, children, action }: { active: (typeof nav)[number]["key"]; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex size-full bg-bg font-sans text-text">
      <aside className="flex w-52 shrink-0 flex-col border-r border-border bg-surface px-3 py-4">
        <div className="mb-6 flex items-center gap-2 px-2">
          <span className="grid size-7 place-items-center rounded-sm bg-product text-sm font-bold text-on-product">T</span>
          <span className="text-md font-semibold">Taskly</span>
        </div>
        <nav className="flex flex-col gap-0.5">
          {nav.map(({ key, label, icon: Icon }) => (
            <span
              key={key}
              data-target={`nav-${key}`}
              className={cn(
                "flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-sm",
                key === active ? "bg-surface-muted font-semibold text-text" : "text-muted",
              )}
            >
              <Icon aria-hidden="true" weight={key === active ? "fill" : "regular"} className="size-4" />
              {label}
            </span>
          ))}
        </nav>
        <div className="mt-8 px-2.5 text-xs font-medium text-subtle">Projects</div>
        {["Website redesign", "Q4 launch", "Mobile app"].map((p, i) => (
          <span key={p} className="flex items-center gap-2 px-2.5 py-1.5 text-sm text-muted">
            <span className={cn("size-2 rounded-pill", i === 0 ? "bg-product" : "bg-border-strong")} />
            {p}
          </span>
        ))}
        <div className="mt-auto flex items-center gap-2 px-2">
          <Avatar initials="PK" tone="accent" />
          <div className="leading-tight">
            <div className="text-sm font-medium">Priya Kapoor</div>
            <div className="text-xs text-subtle">Northwind Studio</div>
          </div>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border bg-surface px-7">
          <h1 className="text-lg font-semibold">{title}</h1>
          <span data-target="search" className="ml-auto flex h-9 w-64 items-center gap-2 rounded-pill bg-surface-muted px-3.5 text-sm text-subtle">
            <MagnifyingGlass aria-hidden="true" className="size-4" /> Search tasks
          </span>
          {action}
        </header>
        <div className="min-h-0 flex-1 p-7">{children}</div>
      </main>
    </div>
  );
}

const primaryBtn = "inline-flex h-9 items-center gap-1.5 rounded-pill bg-product px-4 text-sm font-semibold text-on-product";
const Box = ({ className, children, target }: { className?: string; children: ReactNode; target?: string }) => (
  <div data-target={target} className={cn("rounded-md border border-border bg-surface", className)}>
    {children}
  </div>
);

function Dashboard() {
  const projects = [
    { id: "project-website", name: "Website redesign", done: 68, due: "Oct 24", team: ["PK", "MR", "JL"] },
    { id: "project-q4", name: "Q4 launch", done: 42, due: "Nov 12", team: ["AO", "PK"] },
    { id: "project-mobile", name: "Mobile app", done: 81, due: "Oct 30", team: ["JL", "SB", "MR"] },
  ];
  return (
    <Shell active="home" title="Good morning, Priya" action={<span data-target="new-task" className={primaryBtn}><Plus weight="bold" className="size-4" />New task</span>}>
      <div className="grid grid-cols-3 gap-5">
        {[
          { id: "stat-due", label: "Due this week", value: "12", note: "4 today", tone: "accent" as const },
          { id: "stat-completed", label: "Completed", value: "38", note: "+9 vs last week" },
          { id: "stat-overdue", label: "Overdue", value: "3", note: "Website redesign" },
        ].map((s) => (
          <Box key={s.label} target={s.id} className={cn("p-5", s.tone === "accent" && "border-product-line bg-product-soft")}>
            <div className="text-sm text-muted">{s.label}</div>
            <div className="tabular mt-1 text-3xl font-semibold">{s.value}</div>
            <div className="mt-1 text-xs text-subtle">{s.note}</div>
          </Box>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-[3fr_2fr] gap-5">
        <Box className="p-5">
          <div className="mb-3 text-md font-semibold">Projects</div>
          {projects.map((p) => (
            <div key={p.name} data-target={p.id} className="flex items-center gap-4 border-t border-border py-3.5 first-of-type:border-t-0">
              <div className="w-44 text-sm font-medium">{p.name}</div>
              <div className="h-1.5 flex-1 rounded-pill bg-surface-muted">
                <div className="h-full rounded-pill bg-product" style={{ width: `${p.done}%` }} />
              </div>
              <span className="tabular w-10 text-right text-sm text-muted">{p.done}%</span>
              <Avatars list={p.team} />
              <span className="w-14 text-right text-xs text-subtle">{p.due}</span>
            </div>
          ))}
        </Box>
        <Box className="p-5">
          <div className="mb-3 text-md font-semibold">Due soon</div>
          {[
            ["Homepage hero copy", "Today", "accent", "due-homepage-hero"],
            ["App store screenshots", "Tomorrow", "neutral", "due-app-store"],
            ["Pricing page QA", "Fri", "neutral", "due-pricing-qa"],
            ["Launch email draft", "Mon", "neutral", "due-launch-email"],
          ].map(([t, d, tone, id]) => (
            <div key={t} data-target={id} className="flex items-center gap-2.5 py-2">
              <Circle aria-hidden="true" className="size-4 text-border-strong" />
              <span className="flex-1 text-sm">{t}</span>
              <Status tone={tone as "accent" | "neutral"}>{d}</Status>
            </div>
          ))}
        </Box>
      </div>
    </Shell>
  );
}

function NewProject() {
  return (
    <Shell active="projects" title="New project">
      <Box className="mx-auto max-w-[36rem] p-7">
        <div className="text-xl font-semibold">Create a project</div>
        <div className="mt-1 text-sm text-muted">Projects hold your team&rsquo;s tasks, dates and files.</div>
        <div className="mt-6 text-sm font-medium">Project name</div>
        <div data-target="project-name" className="mt-2 flex h-11 items-center rounded-pill border border-product px-4 text-base ring-3 ring-product-line">Q4 launch</div>
        <div className="mt-5 text-sm font-medium">Template</div>
        <div className="mt-2 flex gap-2">
          {["Kanban board", "Timeline", "Blank"].map((t, i) => (
            <span key={t} data-target={["template-kanban", "template-timeline", "template-blank"][i]} className={cn("rounded-pill border px-4 py-2 text-sm", i === 0 ? "border-product-line bg-product-soft font-medium text-product-ink" : "border-border text-muted")}>
              {t}
            </span>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm font-medium">Members</div>
            <div data-target="members-invite" className="mt-2 flex h-11 items-center gap-2 rounded-pill border border-border px-3">
              <Avatars list={["PK", "AO", "MR"]} />
              <span className="text-sm text-subtle">+ Invite</span>
            </div>
          </div>
          <div>
            <div className="text-sm font-medium">Due date</div>
            <div data-target="due-date" className="mt-2 flex h-11 items-center gap-2 rounded-pill border border-border px-4 text-sm">
              <CalendarBlank aria-hidden="true" className="size-4 text-subtle" /> Dec 12, 2026
            </div>
          </div>
        </div>
        <div className="mt-7 flex justify-end gap-2">
          <span data-target="cancel" className="inline-flex h-9 items-center rounded-pill px-4 text-sm text-muted">Cancel</span>
          <span data-target="create-project" className={primaryBtn}>Create project</span>
        </div>
      </Box>
    </Shell>
  );
}

function Board({ updated = false }: { updated?: boolean }) {
  const cols = [
    { name: "To do", add: "add-task-todo", cards: [["Pricing page QA", "Web", "MR", "Oct 22", "card-pricing-qa"], ["Write launch FAQ", "Content", "AO", "Oct 25", "card-launch-faq"], ["Update footer links", "Web", "JL", "Oct 28", "card-footer-links"]] },
    { name: "In progress", add: "add-task-progress", cards: [["Homepage hero copy", "Content", "PK", "Today", "card-homepage-hero"], ["New navigation", "Design", "SB", "Oct 21", "card-navigation"]] },
    // After the (mock) code change the board gains a Review column.
    ...(updated ? [{ name: "Review", add: "add-task-review", cards: [["Launch email draft", "Content", "AO", "Oct 20", "card-launch-email"], ["Pricing table", "Web", "MR", "Oct 19", "card-pricing-table"]] }] : []),
    { name: "Done", add: "add-task-done", cards: [["Brand colour audit", "Design", "SB", "Oct 14", "card-brand-audit"], ["Analytics events", "Web", "JL", "Oct 15", "card-analytics"], ["Moodboard review", "Design", "PK", "Oct 12", "card-moodboard"]] },
  ];
  return (
    <Shell active="projects" title="Website redesign" action={<Avatars list={["PK", "MR", "JL", "SB"]} />}>
      <div className="mb-4 flex gap-2">
        {["Board", "List", "Timeline"].map((v, i) => (
          <span key={v} data-target={`view-${v.toLowerCase()}`} className={cn("rounded-pill px-3.5 py-1.5 text-sm", i === 0 ? "bg-text font-medium text-surface" : "text-muted")}>{v}</span>
        ))}
      </div>
      <div className={cn("grid gap-5", updated ? "grid-cols-4" : "grid-cols-3")}>
        {cols.map((c) => (
          <div key={c.name} className="rounded-md bg-surface-muted p-3">
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-sm font-semibold">{c.name}</span>
              <span className="tabular text-xs text-subtle">{c.cards.length}</span>
            </div>
            <div className="flex flex-col gap-2.5">
              {c.cards.map(([t, tag, who, due, id], k) => {
                const hot = c.name === "In progress" && k === 0;
                return (
                  <div key={t} data-target={id} className={cn("rounded-sm border bg-surface p-3", hot ? "border-product-line shadow-md" : "border-border")}>
                    <div className="text-sm font-medium">{t}</div>
                    <div className="mt-2.5 flex items-center justify-between">
                      <Status tone={hot ? "accent" : "neutral"}>{tag}</Status>
                      <span className="flex items-center gap-2 text-xs text-subtle">
                        {due}
                        <Avatar initials={who} size="sm" />
                      </span>
                    </div>
                  </div>
                );
              })}
              <span data-target={c.add} className="flex items-center gap-1.5 px-1 py-1 text-sm text-subtle">
                <Plus aria-hidden="true" className="size-3.5" /> Add task
              </span>
            </div>
          </div>
        ))}
      </div>
    </Shell>
  );
}

function Task() {
  return (
    <Shell active="tasks" title="Homepage hero copy">
      <div className="grid grid-cols-[2fr_1fr] gap-6">
        <Box className="p-6">
          <div className="flex items-center gap-2">
            <span data-target="status" className="inline-flex">
              <Status tone="accent">In progress</Status>
            </span>
            <span className="text-xs text-subtle">Website redesign</span>
          </div>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Rewrite the hero headline and subline for the new homepage. Keep it under 12 words and test two versions with the team.
          </p>
          <div className="mt-5 text-sm font-semibold">Subtasks · 2/3</div>
          {[
            ["Draft three headline options", true],
            ["Review with Marco", true],
            ["Final copy to design", false],
          ].map(([t, done], i) => (
            <div key={t as string} data-target={`subtask-${i + 1}`} className="mt-2.5 flex w-fit items-center gap-2.5 text-sm">
              {done ? <CheckCircle aria-hidden="true" weight="fill" className="size-4.5 text-product" /> : <Circle aria-hidden="true" className="size-4.5 text-border-strong" />}
              <span className={done ? "text-subtle line-through" : ""}>{t as string}</span>
            </div>
          ))}
          <div className="mt-6 border-t border-border pt-4">
            <div data-target="comment-marco" className="flex items-start gap-3">
              <Avatar initials="MR" />
              <div>
                <div className="text-sm"><span className="font-semibold">Marco Ruiz</span> <span className="text-subtle">· 2h ago</span></div>
                <div className="mt-0.5 text-sm text-muted">Option B reads best. <span className="font-medium text-product-ink">@Priya</span> can we ship it Friday?</div>
              </div>
            </div>
          </div>
        </Box>
        <div className="flex flex-col gap-4">
          <Box className="p-5">
            <div className="text-xs font-medium text-subtle">Assignee</div>
            <div data-target="assignee" className="mt-2 flex w-fit items-center gap-2.5">
              <Avatar initials="PK" tone="accent" />
              <span className="text-sm font-medium">Priya Kapoor</span>
            </div>
            <div className="mt-4 text-xs font-medium text-subtle">Due date</div>
            <div data-target="task-due" className="mt-1.5 w-fit text-sm font-medium">Friday, Oct 24</div>
            <div className="mt-4 text-xs font-medium text-subtle">Priority</div>
            <div data-target="priority" className="mt-1.5 flex w-fit"><Status tone="danger">High</Status></div>
          </Box>
          <Box target="attachment" className="flex items-center gap-3 p-5 text-sm text-muted">
            <Paperclip aria-hidden="true" className="size-4" /> hero-options.pdf
          </Box>
          <Box target="comments" className="flex items-center gap-3 p-5 text-sm text-muted">
            <ChatCircle aria-hidden="true" className="size-4" /> 4 comments
          </Box>
        </div>
      </div>
    </Shell>
  );
}

function Timeline() {
  const weeks = ["Oct 6", "Oct 13", "Oct 20", "Oct 27", "Nov 3", "Nov 10"];
  const rows = [
    ["Research", 0, 1.6, "SB", "bar-research"],
    ["Wireframes", 1, 1.8, "PK", "bar-wireframes"],
    ["Homepage hero copy", 2.1, 1.4, "PK", "bar-homepage-hero"],
    ["New navigation", 2.4, 1.8, "SB", "bar-navigation"],
    ["Build & QA", 3.4, 1.7, "JL", "bar-build-qa"],
    ["Launch", 5.1, 0.8, "AO", "bar-launch"],
  ] as const;
  return (
    <Shell active="timeline" title="Q4 launch · Timeline">
      <Box className="h-full overflow-hidden">
        <div className="grid grid-cols-[200px_1fr] border-b border-border text-xs text-subtle">
          <span className="px-4 py-3">Task</span>
          <div className="grid grid-cols-6">
            {weeks.map((w) => (
              <span key={w} className="border-l border-border px-3 py-3">{w}</span>
            ))}
          </div>
        </div>
        <div className="relative">
          {rows.map(([name, start, len, who, id], i) => (
            <div key={name} className="grid h-16 grid-cols-[200px_1fr] items-center border-b border-border">
              <span className="flex items-center gap-2 px-4 text-sm">
                <Avatar initials={who} size="sm" />
                {name}
              </span>
              <div className="relative h-full">
                <div
                  data-target={id}
                  className={cn(
                    "absolute top-1/2 flex h-8 -translate-y-1/2 items-center rounded-pill px-3 text-xs font-medium",
                    i === 2 || i === 3 ? "bg-product-soft text-product-ink ring-1 ring-product-line" : "bg-surface-sunken text-muted",
                  )}
                  style={{ left: `${(start / 6) * 100}%`, width: `${(len / 6) * 100}%` }}
                >
                  {len > 1 ? name : ""}
                </div>
              </div>
            </div>
          ))}
          <div className="absolute inset-y-0 w-0.5 bg-product" style={{ left: `calc(200px + (100% - 200px) * ${2.6 / 6})` }} />
        </div>
      </Box>
    </Shell>
  );
}

function Reports() {
  const bars = [22, 28, 25, 34, 31, 38, 44];
  return (
    <Shell active="reports" title="Reports · This week">
      <div className="grid grid-cols-4 gap-5">
        {[
          ["Tasks completed", "38", "+12%", "report-completed"],
          ["On-time rate", "91%", "+4%", "report-on-time"],
          ["Open tasks", "46", "-6", "report-open"],
          ["Active projects", "3", "", "report-projects"],
        ].map(([l, v, d, id]) => (
          <Box key={l} target={id} className="p-5">
            <div className="text-sm text-muted">{l}</div>
            <div className="tabular mt-1 text-2xl font-semibold">{v}</div>
            {d ? <div className="mt-1 text-xs font-medium text-product-ink">{d}</div> : <div className="mt-1 text-xs text-subtle">No change</div>}
          </Box>
        ))}
      </div>
      <div className="mt-5 grid grid-cols-[3fr_2fr] gap-5">
        <Box className="p-5">
          <div className="text-md font-semibold">Completed per week</div>
          <div className="mt-4 flex h-52 items-end gap-4 border-b border-border pb-0">
            {bars.map((b, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-2">
                <span className="tabular text-xs text-subtle">{b}</span>
                <div
                  data-target={i === bars.length - 1 ? "bar-this-week" : undefined}
                  className={cn("w-full rounded-t-xs", i === bars.length - 1 ? "bg-product" : "bg-surface-sunken")}
                  style={{ height: `${(b / 44) * 160}px` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-subtle">
            {["Sep 1", "Sep 8", "Sep 15", "Sep 22", "Sep 29", "Oct 6", "Oct 13"].map((w) => (
              <span key={w} className="flex-1 text-center">{w}</span>
            ))}
          </div>
        </Box>
        <Box target="by-project" className="p-5">
          <div className="text-md font-semibold">By project</div>
          {[["Website redesign", 18], ["Mobile app", 13], ["Q4 launch", 7]].map(([p, n]) => (
            <div key={p} className="mt-4 flex items-center justify-between text-sm">
              <span>{p}</span>
              <span className="tabular font-medium">{n} done</span>
            </div>
          ))}
          <div data-target="insight" className="mt-6 rounded-sm bg-surface-muted p-3 text-sm text-muted">Mobile app is 2 days ahead of plan.</div>
        </Box>
      </div>
    </Shell>
  );
}

const screens: Record<MockKind, (props: { updated?: boolean }) => ReactNode> = {
  dashboard: Dashboard,
  "new-project": NewProject,
  board: Board,
  task: Task,
  timeline: Timeline,
  reports: Reports,
};

/** One Taskly screen at design size (1280×720). Memoised: it never changes. */
export const TasklyScreen = memo(function TasklyScreen({ kind, updated }: { kind: string; updated?: boolean }) {
  const S = screens[kind as MockKind] ?? Dashboard;
  return (
    <div style={{ width: STAGE_W, height: STAGE_H }} className="theme-light overflow-hidden">
      <S updated={updated} />
    </div>
  );
});

/** Scales a Taskly screen to the width of its container (thumbnails). */
export function TasklyThumb({ kind, updated, className }: { kind: string; updated?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / STAGE_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div aria-hidden="true" inert className={cn("theme-light overflow-hidden rounded-sm border border-border bg-bg", className)}>
      <div ref={ref} className="relative aspect-video w-full">
        {scale > 0 ? (
          <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
            <TasklyScreen kind={kind} updated={updated} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
