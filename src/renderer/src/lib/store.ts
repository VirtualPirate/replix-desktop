import { create } from "zustand";
import type { FolderInfo, RenderResult } from "@shared/ipc";
import { DEFAULT_EFFORT, DEFAULT_MODEL, DEFAULT_OPTIONS, DEFAULT_STYLE, legacyAgent, EFFORTS } from "@shared/options";
import type { Agent, ModelInfo, ChatMessage, Cli, Demo, Effort, JobKind, Model, OptionKey, Options, Project, Step, Style, ToolsTab } from "@shared/types";

// One store for the whole app. Projects, demos and settings are saved to the
// SQLite database in the main process by lib/db-sync.ts (domain types: @shared/types).
// A project is a code folder; each demo is one conversation (/p/[id]/d/[demoId])
// where every message that runs adds a version. lib/orchestrator.ts starts the
// runs and lib/jobs.ts applies their events, both through the run actions here.

export type UserMessage = Extract<ChatMessage, { role: "user" }>;

const uid = () => Math.random().toString(36).slice(2, 10);

type Id = string;
type State = {
  hydrated: boolean;
  projects: Project[];
  demos: Demo[];
  /** The Claude Code CLI found on this computer (no accounts on desktop). */
  cli: Cli | null;
  codex: Cli | null;
  agent: Agent | null;
  codexModels: ModelInfo[];
  modelStatus: "idle" | "loading" | "ready" | "error";
  modelError: string;
  /** The model new demos start with: the last one picked. */
  model: Model | null;
  /** The effort new demos start with: the last one picked. */
  effort: Effort | null;
  /** Runs (runIds) being stopped: from the Stop click until the run ends in any way. Not saved. */
  stopping: Id[];
  /** null: Claude Code is gone (Settings › Check again), so the setup gate shows again. */
  connectCli: (cli: Cli | null, codex: Cli | null) => void;

  // Projects (by project id)
  createProject: (folder: FolderInfo) => { projectId: Id; demoId: Id };
  renameProject: (id: Id, name: string) => void;
  duplicateProject: (id: Id) => void;
  setArchived: (id: Id, archived: boolean) => void;
  deleteProject: (id: Id) => void;

  // Demos (by demo id, except createDemo)
  createDemo: (projectId: Id) => Id;
  renameDemo: (id: Id, name: string) => void;
  duplicateDemo: (id: Id) => void;
  deleteDemo: (id: Id) => void;
  setTab: (id: Id, tab: ToolsTab) => void;
  /** Also becomes the model of the next new demo. */
  setModel: (id: Id, agent: Agent, model: Model) => void;
  /** Also becomes the effort of the next new demo. */
  setEffort: (id: Id, effort: Effort) => void;
  /** Only while the demo has no version and no run in progress. New demos always start at the default. */
  setStyle: (id: Id, style: Style) => void;
  /** A Tools edit: `key`'s pill turns yellow until the next Send, even if the value is set back. */
  setOptions: (id: Id, patch: Partial<Options>, key: OptionKey) => void;

  /** Send: the message carries every option and the yellow pills, which clear; before v1, the style too. */
  addUserMessage: (id: Id, text: string) => UserMessage | null;
  /** A progress card for a run of the user message `message`. Returns its id, the job's runId. */
  startRun: (id: Id, kind: JobKind, version: number, message: Id) => Id;
  setSteps: (id: Id, runId: Id, steps: Step[]) => void;
  /** The run's version is made: saves it and adds its card. */
  finishRun: (id: Id, runId: Id, result: RenderResult) => void;
  /** The run failed: an error card with Try again, the steps done so far stay. */
  failRun: (id: Id, runId: Id, detail: string) => void;
  /** Stop clicked (true), or the stop failed (false). */
  setStopping: (runId: Id, on: boolean) => void;
  /** The user stopped the run: as failRun, with the stopped card. Nothing is saved. */
  stopRun: (id: Id, runId: Id) => void;
};

/** The latest run, version or error card. A run card there is the run in progress. */
export const lastCard = (d: Pick<Demo, "chat">) => d.chat.findLast((m) => m.role === "run" || m.role === "version" || m.role === "error");

/** The error text of a run whose job is gone (the app quit, or the demo was copied mid-run). */
export const interrupted = (run: { kind: JobKind; version: number }) => `${run.kind === "make" ? "Making" : "Rendering"} v${run.version} was interrupted.`;

export const pendingRun = (d: Pick<Demo, "chat">) => {
  const c = lastCard(d);
  return c?.role === "run" ? c : null;
};

export const useStore = create<State>()((set, get) => {
  const find = (id: Id) => get().demos.find((d) => d.id === id);
  const touchProject = (projects: Project[], projectId: Id) => projects.map((p) => (p.id === projectId ? { ...p, updatedAt: Date.now() } : p));
  /** Patch a demo (and bump its project's "updated" time). */
  const patch = (id: Id, fn: (d: Demo) => Partial<Demo>) =>
    set((s) => {
      const d = s.demos.find((x) => x.id === id);
      if (!d) return {};
      const change = fn(d);
      if (!Object.keys(change).length) return {};
      return { demos: s.demos.map((x) => (x.id === id ? { ...x, ...change, updatedAt: Date.now() } : x)), projects: touchProject(s.projects, d.projectId) };
    });
  const patchProject = (id: Id, change: Partial<Project>) => set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...change, updatedAt: Date.now() } : p)) }));
  /** "New demo", then "New demo 2", "New demo 3"… within the project. */
  const demoName = (projectId: Id) => {
    const taken = new Set(get().demos.flatMap((d) => (d.projectId === projectId ? [d.name] : [])));
    let n = 1;
    while (taken.has(n > 1 ? `New demo ${n}` : "New demo")) n++;
    return n > 1 ? `New demo ${n}` : "New demo";
  };
  const newDemo = (projectId: Id, now = Date.now()): Demo => {
    const s = get();
    const rememberedAgent = s.agent ?? legacyAgent(s.model);
    const agent = s.model && (rememberedAgent === "claude" ? s.cli : s.codex) ? rememberedAgent : s.cli ? "claude" : "codex";
    const info = agent === "codex" ? s.codexModels.find((m) => m.id === s.model) ?? s.codexModels.find((m) => m.isDefault) ?? s.codexModels[0] : undefined;
    const efforts = info?.efforts ?? EFFORTS;
    return {
      id: uid(), projectId, name: demoName(projectId), agent,
      model: agent === "codex" ? info?.id ?? "" : rememberedAgent === "claude" ? s.model ?? DEFAULT_MODEL : DEFAULT_MODEL,
      effort: s.effort && efforts.some((e) => e.id === s.effort) ? s.effort : info?.defaultEffort ?? DEFAULT_EFFORT,
      style: DEFAULT_STYLE, options: DEFAULT_OPTIONS, changed: [], tab: "audio", chat: [], versions: [], createdAt: now, updatedAt: now,
    };
  };
  // A copy never inherits a run in progress: its job reports to the original.
  // A run in progress stays with the original: the copy shows it interrupted, with Try again.
  const copyDemo = (d: Demo, projectId: Id, name = d.name): Demo => {
    const run = pendingRun(d);
    const chat: ChatMessage[] = run
      ? [...d.chat.map((m) => (m === run ? { ...run, steps: run.steps.filter((x) => x.done) } : m)), { id: uid(), role: "error", version: run.version, text: interrupted(run), message: run.message }]
      : d.chat;
    return { ...structuredClone({ ...d, chat }), id: uid(), projectId, name, createdAt: Date.now(), updatedAt: Date.now() };
  };
  /** Ends the demo's pending run `runId` with an error card; the steps done so far stay. */
  const endRun = (id: Id, runId: Id, card: (d: Demo) => { text: string; stopped?: true }) => {
    patch(id, (d) => {
      const run = pendingRun(d);
      if (run?.id !== runId) return {};
      return {
        chat: [
          ...d.chat.map((m) => (m === run ? { ...run, steps: run.steps.filter((s) => s.done) } : m)),
          { id: uid(), role: "error", version: run.version, ...card(d), message: run.message },
        ],
      };
    });
    get().setStopping(runId, false);
  };

  return {
    hydrated: false,
    projects: [],
    demos: [],
    cli: null,
    codex: null,
    agent: null,
    codexModels: [],
    modelStatus: "idle",
    modelError: "",
    model: null,
    effort: null,
    stopping: [],
    connectCli: (cli, codex) => set({ cli, codex }),

    createProject: (folder) => {
      const now = Date.now();
      const project: Project = { id: uid(), name: folder.name, folder: folder.path, archived: false, createdAt: now, updatedAt: now };
      const demo = newDemo(project.id, now);
      set((s) => ({ projects: [project, ...s.projects], demos: [demo, ...s.demos] }));
      return { projectId: project.id, demoId: demo.id };
    },

    renameProject: (id, name) => patchProject(id, { name: name.trim() || "Untitled" }),

    duplicateProject: (id) => {
      const src = get().projects.find((p) => p.id === id);
      if (!src) return;
      const copy: Project = { ...src, id: uid(), name: `${src.name} (copy)`, archived: false, createdAt: Date.now(), updatedAt: Date.now() };
      const demos = get().demos.filter((d) => d.projectId === id).map((d) => copyDemo(d, copy.id));
      set((s) => ({ projects: [copy, ...s.projects], demos: [...demos, ...s.demos] }));
    },

    setArchived: (id, archived) => patchProject(id, { archived }),

    deleteProject: (id) => set((s) => ({ projects: s.projects.filter((p) => p.id !== id), demos: s.demos.filter((d) => d.projectId !== id) })),

    createDemo: (projectId) => {
      if (!get().projects.some((p) => p.id === projectId)) return "";
      const demo = newDemo(projectId);
      set((s) => ({ demos: [demo, ...s.demos], projects: touchProject(s.projects, projectId) }));
      return demo.id;
    },

    renameDemo: (id, name) => patch(id, () => ({ name: name.trim() || "New demo" })),

    duplicateDemo: (id) => {
      const d = find(id);
      if (!d) return;
      const copy = copyDemo(d, d.projectId, `${d.name} (copy)`);
      set((s) => ({ demos: [copy, ...s.demos], projects: touchProject(s.projects, d.projectId) }));
    },

    deleteDemo: (id) => {
      const d = find(id);
      set((s) => ({ demos: s.demos.filter((x) => x.id !== id), projects: d ? touchProject(s.projects, d.projectId) : s.projects }));
    },

    setTab: (id, tab) => patch(id, (d) => (d.tab === tab ? {} : { tab })),

    setModel: (id, agent, model) => {
      const d = find(id);
      const info = agent === "codex" ? get().codexModels.find((m) => m.id === model) : undefined;
      if (agent === "codex" && !info) return;
      const allowed = info?.efforts ?? EFFORTS;
      const effort = allowed.some((e) => e.id === d?.effort) ? d!.effort : info?.defaultEffort ?? DEFAULT_EFFORT;
      set({ agent, model, effort });
      patch(id, () => ({ agent, model, effort }));
    },

    setEffort: (id, effort) => {
      set({ effort });
      patch(id, () => ({ effort }));
    },

    setStyle: (id, style) => patch(id, (d) => (d.versions.length || pendingRun(d) || d.style === style ? {} : { style })),

    // Picking the value that's already set isn't an edit.
    setOptions: (id, change, key) =>
      patch(id, (d) =>
        Object.entries(change).every(([k, v]) => d.options[k as keyof Options] === v)
          ? {}
          : { options: { ...d.options, ...change }, changed: d.changed.includes(key) ? d.changed : [...d.changed, key] },
      ),

    addUserMessage: (id, text) => {
      const d = find(id);
      if (!d) return null;
      const m: UserMessage = { id: uid(), role: "user", text, options: d.options, changed: d.changed, ...(d.versions.length ? {} : { style: d.style }) };
      patch(id, (x) => ({ chat: [...x.chat, m], changed: [] }));
      return m;
    },

    startRun: (id, kind, version, message) => {
      const runId = uid();
      patch(id, (d) => ({ chat: [...d.chat, { id: runId, role: "run", kind, agent: d.agent, version, steps: [], message }] }));
      return runId;
    },

    setSteps: (id, runId, steps) => patch(id, (d) => (pendingRun(d)?.id === runId ? { chat: d.chat.map((m) => (m.id === runId ? { ...m, steps } : m)) } : {})),

    finishRun: (id, runId, r) => {
      // A done that beat the stop: the version is made all the same.
      patch(id, (d) => {
        const run = pendingRun(d);
        if (run?.id !== runId) return {};
        const sent = d.chat.find((m): m is UserMessage => m.role === "user" && m.id === run.message);
        const n = run.version;
        return {
          versions: [...d.versions, { number: n, createdAt: Date.now(), options: sent?.options ?? d.options, ...r }],
          chat: [
            ...d.chat.map((m) => (m === run ? { ...run, steps: run.steps.map((s) => ({ ...s, done: true })) } : m)),
            { id: uid(), role: "version", version: n },
          ],
        };
      });
      get().setStopping(runId, false);
    },

    failRun: (id, runId, detail) => endRun(id, runId, () => ({ text: detail })),

    setStopping: (runId, on) => set((s) => (s.stopping.includes(runId) === on ? {} : { stopping: on ? [...s.stopping, runId] : s.stopping.filter((x) => x !== runId) })),

    stopRun: (id, runId) =>
      endRun(id, runId, (d) => {
        const latest = d.versions.at(-1);
        return { text: latest ? `Nothing was saved. v${latest.number} is still the latest.` : "Nothing was saved.", stopped: true };
      }),
  };
});

export const useProject = (id: string | undefined) => useStore((s) => (id ? s.projects.find((p) => p.id === id) : undefined));
export const useDemo = (id: string | undefined) => useStore((s) => (id ? s.demos.find((d) => d.id === id) : undefined));

/** "acme-launch-video-v2.mp4" */
export function videoFileName(projectName: string, demoName: string, version: number) {
  // "Résumé flow" → "resume-flow": accents come off before the rest is dropped.
  const slug = (t: string) => t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${[slug(projectName), slug(demoName)].filter(Boolean).join("-")}-v${version}.mp4`;
}

/** "0:58" */
export const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// Onboarding is a per-browser flag, kept outside the store on purpose.
const ONBOARDING_KEY = "seenOnboarding";
export function hasSeenOnboarding() {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === "1";
  } catch {
    return false;
  }
}
export function markOnboardingSeen() {
  try {
    localStorage.setItem(ONBOARDING_KEY, "1");
  } catch {
    // Storage unavailable: onboarding shows again next time, which is fine.
  }
}
