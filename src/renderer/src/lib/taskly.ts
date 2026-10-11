// MOCK (phase 1): "Taskly", the example product every project analyses to.
// It produces the real `Analysis` shape (@shared/types) with one view per
// mock screen (view id === MockKind, no snapshot image yet). The real analyze
// job replaces all of this; delete the file with components/taskly.
import type { Analysis, ProductFeature, ProductScreen, ProductView, ProductWorkflow, PromptSuggestion, SceneIdea } from "@shared/types";

/** The six Taskly screens we can actually render (thumbnails + preview). */
export type MockKind = "dashboard" | "new-project" | "board" | "task" | "timeline" | "reports";

export const mockScreens: { kind: MockKind; name: string }[] = [
  { kind: "dashboard", name: "Dashboard" },
  { kind: "new-project", name: "New project form" },
  { kind: "board", name: "Project board" },
  { kind: "task", name: "Task detail" },
  { kind: "timeline", name: "Timeline" },
  { kind: "reports", name: "Reports" },
];

export const mockName = (k: string) => mockScreens.find((m) => m.kind === k)?.name ?? k;

/** Clickable elements on each mock screen, matched by `data-target` in the markup. */
export type MockTarget = { id: string; label: string };

const shellTargets: MockTarget[] = [
  { id: "nav-home", label: "Home in the sidebar" },
  { id: "nav-tasks", label: "My tasks in the sidebar" },
  { id: "nav-projects", label: "Projects in the sidebar" },
  { id: "nav-timeline", label: "Timeline in the sidebar" },
  { id: "nav-reports", label: "Reports in the sidebar" },
  { id: "nav-team", label: "Team in the sidebar" },
  { id: "search", label: "Search box" },
];

export const mockTargets: Record<MockKind, MockTarget[]> = {
  dashboard: [
    { id: "new-task", label: "New task button" },
    { id: "stat-due", label: "Due this week card" },
    { id: "stat-completed", label: "Completed card" },
    { id: "stat-overdue", label: "Overdue card" },
    { id: "project-website", label: "Website redesign row" },
    { id: "project-q4", label: "Q4 launch row" },
    { id: "project-mobile", label: "Mobile app row" },
    { id: "due-homepage-hero", label: "Homepage hero copy" },
    { id: "due-app-store", label: "App store screenshots" },
    { id: "due-pricing-qa", label: "Pricing page QA" },
    { id: "due-launch-email", label: "Launch email draft" },
    ...shellTargets,
  ],
  "new-project": [
    { id: "project-name", label: "Project name field" },
    { id: "template-kanban", label: "Kanban board template" },
    { id: "template-timeline", label: "Timeline template" },
    { id: "template-blank", label: "Blank template" },
    { id: "members-invite", label: "Invite members" },
    { id: "due-date", label: "Due date field" },
    { id: "cancel", label: "Cancel button" },
    { id: "create-project", label: "Create project button" },
    ...shellTargets,
  ],
  board: [
    { id: "view-board", label: "Board view tab" },
    { id: "view-list", label: "List view tab" },
    { id: "view-timeline", label: "Timeline view tab" },
    { id: "card-pricing-qa", label: "Pricing page QA card" },
    { id: "card-launch-faq", label: "Write launch FAQ card" },
    { id: "card-footer-links", label: "Update footer links card" },
    { id: "card-homepage-hero", label: "Homepage hero copy card" },
    { id: "card-navigation", label: "New navigation card" },
    { id: "card-brand-audit", label: "Brand colour audit card" },
    { id: "card-analytics", label: "Analytics events card" },
    { id: "card-moodboard", label: "Moodboard review card" },
    { id: "add-task-todo", label: "Add task in To do" },
    { id: "add-task-progress", label: "Add task in In progress" },
    { id: "add-task-done", label: "Add task in Done" },
    ...shellTargets,
  ],
  task: [
    { id: "status", label: "Status" },
    { id: "subtask-1", label: "First subtask" },
    { id: "subtask-2", label: "Second subtask" },
    { id: "subtask-3", label: "Third subtask" },
    { id: "comment-marco", label: "Marco's comment" },
    { id: "assignee", label: "Assignee" },
    { id: "task-due", label: "Due date" },
    { id: "priority", label: "Priority" },
    { id: "attachment", label: "Attachment" },
    { id: "comments", label: "Comments" },
    ...shellTargets,
  ],
  timeline: [
    { id: "bar-research", label: "Research bar" },
    { id: "bar-wireframes", label: "Wireframes bar" },
    { id: "bar-homepage-hero", label: "Homepage hero copy bar" },
    { id: "bar-navigation", label: "New navigation bar" },
    { id: "bar-build-qa", label: "Build & QA bar" },
    { id: "bar-launch", label: "Launch bar" },
    ...shellTargets,
  ],
  reports: [
    { id: "report-completed", label: "Tasks completed card" },
    { id: "report-on-time", label: "On-time rate card" },
    { id: "report-open", label: "Open tasks card" },
    { id: "report-projects", label: "Active projects card" },
    { id: "bar-this-week", label: "This week's bar" },
    { id: "by-project", label: "By project list" },
    { id: "insight", label: "Plan insight" },
    ...shellTargets,
  ],
};

/** The element Replix focuses on by default for each screen. */
export const defaultTarget: Record<string, string> = {
  dashboard: "stat-due",
  "new-project": "create-project",
  board: "card-homepage-hero",
  task: "assignee",
  timeline: "bar-homepage-hero",
  reports: "bar-this-week",
};

export const targetLabel = (kind: string, id: string) => {
  const targets = mockTargets[kind as MockKind] ?? [];
  return targets.find((t) => t.id === id)?.label ?? targets[0]?.label ?? id;
};

/** Ideas for new scenes, drawn from Taskly's features, workflows and screens. `match` finds them in existing scenes. */
export const sceneIdeas: SceneIdea[] = [
  { label: "Invite a teammate", match: ["invite", "teammate"] },
  { label: "Comments & mentions", match: ["comment", "mention"] },
  { label: "Check the inbox", match: ["inbox"] },
  { label: "Team workload", match: ["workload", "overloaded"] },
  { label: "Plan a sprint on the timeline", match: ["sprint"] },
  { label: "Drag a card to Done", match: ["drag"] },
  { label: "Start from a template", match: ["template"] },
  { label: "Weekly progress report", match: ["report"] },
  { label: "Assign a task", match: ["assign"] },
  { label: "Spot overlapping work", match: ["overlap"] },
];

export const tasklyScreens: ProductScreen[] = [
  { id: "dashboard", name: "Dashboard", view: "dashboard", path: "/" },
  { id: "my-tasks", name: "My tasks", view: "dashboard", path: "/tasks" },
  { id: "projects", name: "Projects", view: "dashboard", path: "/projects" },
  { id: "board", name: "Project board", view: "board", path: "/projects/:id/board" },
  { id: "task", name: "Task detail", view: "task", path: "/tasks/:id" },
  { id: "timeline", name: "Timeline", view: "timeline", path: "/projects/:id/timeline" },
  { id: "calendar", name: "Calendar", view: "timeline", path: "/calendar" },
  { id: "inbox", name: "Inbox", view: "task", path: "/inbox" },
  { id: "team", name: "Team", view: "reports", path: "/team" },
  { id: "reports", name: "Reports", view: "reports", path: "/reports" },
  { id: "new-project", name: "New project", view: "new-project", path: "/projects/new" },
  { id: "integrations", name: "Integrations", view: "new-project", path: "/settings/integrations" },
  { id: "settings", name: "Workspace settings", view: "new-project", path: "/settings" },
  { id: "onboarding", name: "Onboarding", view: "new-project", path: "/welcome" },
];

const features: ProductFeature[] = [
  { id: "f-boards", name: "Kanban boards", description: "Drag tasks between columns to show progress at a glance.", screenId: "board", starred: true, hidden: false },
  { id: "f-assign", name: "Assignees & due dates", description: "Give every task an owner and a deadline, with reminders.", screenId: "task", starred: false, hidden: false },
  { id: "f-timeline", name: "Timeline view", description: "Plan work across weeks and spot overlapping tasks.", screenId: "timeline", starred: false, hidden: false },
  { id: "f-comments", name: "Comments & mentions", description: "Discuss a task in place and @mention teammates.", screenId: "task", starred: false, hidden: false },
  { id: "f-workload", name: "Team workload", description: "See who is overloaded before the week starts.", screenId: "team", starred: false, hidden: false },
  { id: "f-new", name: "Project templates", description: "Start a project from a board, timeline or blank template.", screenId: "new-project", starred: false, hidden: false },
  { id: "f-reports", name: "Progress reports", description: "Weekly summaries of what shipped and what slipped.", screenId: "reports", starred: false, hidden: false },
  { id: "f-dashboard", name: "Home dashboard", description: "Everything due this week across every project.", screenId: "dashboard", starred: false, hidden: false },
];

const workflows: ProductWorkflow[] = [
  { id: "w-create-project", name: "Create a project", steps: 4 },
  { id: "w-add-task", name: "Add and assign a task", steps: 5 },
  { id: "w-move-task", name: "Move a task across the board", steps: 2 },
  { id: "w-plan", name: "Plan a sprint on the timeline", steps: 6 },
  { id: "w-invite", name: "Invite a teammate", steps: 3 },
  { id: "w-review", name: "Review weekly progress", steps: 3 },
];

const interactions = [
  "Open the project switcher", "Create a new project", "Pick a project template", "Name a project",
  "Add a task from the board", "Add a task with the quick-add bar", "Drag a card between columns",
  "Reorder cards in a column", "Open a task", "Assign a teammate", "Set a due date", "Add a subtask",
  "Tick off a subtask", "Write a comment", "@mention a teammate", "Attach a file", "Change task priority",
  "Filter the board by assignee", "Search tasks", "Switch to timeline view", "Drag a task on the timeline",
  "Zoom the timeline to months", "Open the calendar", "Mark an inbox item as read", "Invite by email",
  "Change a member's role", "Open workload view", "Export a report", "Connect Slack", "Connect GitHub",
  "Rename the workspace", "Toggle dark mode",
];

export function createTasklyAnalysis(): Analysis {
  const now = Date.now();
  const views: ProductView[] = mockScreens.map(({ kind, name }) => ({
    id: kind,
    name,
    path: tasklyScreens.find((s) => s.view === kind)?.path ?? "/",
    line: "",
    html: "",
    image: "",
    targets: mockTargets[kind].map((t) => ({ ...t, x: 0, y: 0, w: 0, h: 0 })),
    defaultTarget: defaultTarget[kind],
    sourceFiles: [],
    updatedAt: now,
  }));
  return {
    productName: "Taskly",
    summary: "project management for small teams",
    framework: "Next.js app",
    fileCount: 214,
    hasLogin: true,
    views,
    screens: tasklyScreens.map((s) => ({ ...s })),
    features: features.map((f) => ({ ...f })),
    workflows: workflows.map((w) => ({ ...w })),
    interactions: [...interactions],
    suggestions: promptSuggestions.map((p) => ({ ...p })),
    ideas: sceneIdeas.map((i) => ({ ...i, match: [...i.match] })),
  };
}

export function screenById(id: string) {
  return tasklyScreens.find((s) => s.id === id) ?? tasklyScreens[0];
}

// Brief suggestions.
export const promptSuggestions: PromptSuggestion[] = [
  { label: "Full product tour", seconds: 60, purpose: "Product tour", prompt: "A full product tour of Taskly for new visitors: dashboard, boards, tasks, the timeline and reports." },
  { label: "How to create a project", seconds: 20, purpose: "Onboarding", prompt: "A short how-to: create a new project in Taskly, add the first task and assign it." },
  { label: "Launch teaser", seconds: 30, purpose: "Launch", prompt: "A punchy launch teaser for Taskly with fast cuts across boards, the timeline and reports." },
  { label: "Timeline deep dive", seconds: 45, purpose: "Feature update", prompt: "Show how teams plan a sprint on Taskly's timeline and spot overlapping work." },
];
