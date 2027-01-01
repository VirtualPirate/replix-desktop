import { create } from "zustand";
import type { FolderInfo, RenderResult } from "@shared/ipc";
import { AGENTS, DEFAULT_EFFORT, DEFAULT_FRAME, DEFAULT_OPTIONS, DEFAULT_STYLE, STYLES, currentModel, frameFits, frameOf, isUserStyle, isUserTrack, modelAgent, recommendedModel, trackLabel } from "@shared/options";
import type { Agent, ChatMessage, Cli, Demo, Effort, JobKind, Model, Music, OptionKey, Options, Project, Step, Style, ToolsTab, UserStyle, UserTrack } from "@shared/types";
import { api } from "./api";

// One store for the whole app. Projects, demos and settings are saved to the
// SQLite database in the main process by lib/db-sync.ts (domain types: @shared/types).
// A project is a code folder; each demo is one conversation (/p/[id]/d/[demoId])
// where every message that runs adds a version. lib/orchestrator.ts starts the
// runs and lib/jobs.ts applies their events, both through the run actions here.

export type UserMessage = Extract<ChatMessage, { role: "user" }>;
type ExportCard = Extract<ChatMessage, { role: "export" }>;
/** A file being added to the user's music (music.add), or one that failed (`error`) until dismissed. Not saved. */
export type MusicImport = { key: string; name: string; error: string | null };
/** The style browser while it's open: the demo whose style it picks (null: none can change, e.g. opened from a toast),
 *  and the rail row and style it opens on (the demo's style and All when left out). Not saved. */
export type StyleBrowserState = { demoId: string | null; row?: string; selected?: Style };

const uid = () => Math.random().toString(36).slice(2, 10);

type Id = string;
type State = {
  hydrated: boolean;
  projects: Project[];
  demos: Demo[];
  /** The Claude Code CLI found on this computer (no accounts on desktop). */
  cli: Cli | null;
  /** The Codex CLI found on this computer. */
  codex: Cli | null;
  /** The model new demos start with: the last one picked. */
  model: Model | null;
  /** The effort new demos start with: the last one picked. */
  effort: Effort | null;
  /** Runs and exports (runIds) being stopped: from the Stop click until it ends in any way. Not saved. */
  stopping: Id[];
  /** The user's tracks (music.list; main saves them), removed ones too: a demo may still pick one. */
  tracks: UserTrack[];
  /** Files being added to the user's music, and failed ones until dismissed. Not saved. */
  imports: MusicImport[];
  /** Demos whose Frame the user has picked (even to the value it had): their preview shows the sample still before v1. Not saved. */
  framePicked: Id[];
  /** The track new demos start with (Make default); null = DEFAULT_OPTIONS.music. See defaultMusic(). */
  defaultMusic: Music | null;
  /** The styles starred in the style browser: at the top of the Style menu. */
  favoriteStyles: Style[];
  /** The user's styles (styles.list; main saves them and their style jobs' state), removed ones too: a demo may still use one. */
  userStyles: UserStyle[];
  /** The style browser, mounted at app level (app-shell.tsx) so a toast can open it. */
  styleBrowser: StyleBrowserState | null;
  /** What a detect found. Neither (Settings › Check again): the setup gate shows again. */
  connectCli: (found: Record<Agent, Cli | null>) => void;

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
  /** Also becomes the model of the next new demo. The model decides the agent that runs. */
  setModel: (id: Id, model: Model) => void;
  /** Also becomes the effort of the next new demo. */
  setEffort: (id: Id, effort: Effort) => void;
  /** Only while the demo has no version and no run in progress. New demos always start at the default. The frame goes back to the new style's default. */
  setStyle: (id: Id, style: Style) => void;
  /** A Tools edit: `key`'s pill turns yellow until the next Send, even if the value is set back. Format 9:16 on the Laptop frame falls back to the style's frame, and that pill turns yellow too. */
  setOptions: (id: Id, patch: Partial<Options>, key: OptionKey) => void;

  /** Send: the message carries every option and the yellow pills, which clear; before v1, the style too; any reference images. */
  addUserMessage: (id: Id, text: string, images?: string[]) => UserMessage | null;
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

  /** Export… › 4K: a running export card (no steps yet) at the end of the chat. Not a run. Returns its id, the job's runId. */
  startExport: (id: Id, version: number) => Id;
  setExportSteps: (id: Id, runId: Id, steps: Step[]) => void;
  /** The export's end: saved, failed or stopped. Only a running export card changes. */
  endExport: (id: Id, runId: Id, end: { status: "saved"; path: string } | { status: "error"; text: string } | { status: "stopped" }) => void;

  // The user's music (main writes the rows; these call it and keep the store in step)
  /** One music.add per file, in order; each shows as an import until it's added or has failed. Resolves to the tracks
   *  added, in order. */
  addMusic: (files: File[]) => Promise<UserTrack[]>;
  dismissImport: (key: string) => void;
  /** An empty name keeps the old one. */
  renameMusic: (id: Id, name: string) => Promise<void>;
  /** Removing the default track sets the default back to null. */
  removeMusic: (id: Id) => Promise<void>;
  setDefaultMusic: (music: Music) => void;
  toggleFavoriteStyle: (style: Style) => void;

  // The user's styles (main writes the rows; these call it and keep the store in step)
  openStyleBrowser: (at: StyleBrowserState) => void;
  closeStyleBrowser: () => void;
  /** Lists them again (after a create, a job start or a delete). */
  loadStyles: () => Promise<void>;
  /** A style job's event, mirrored onto its row while it is that run's: steps, or how it ended. */
  setStyleRun: (id: string, runId: Id, change: Partial<NonNullable<UserStyle["run"]>>) => void;
  /** The row as main saved it (a finished pass, a rename). */
  putStyle: (style: UserStyle) => void;
  renameStyle: (id: string, label: string, short: string) => Promise<void>;
  removeStyle: (id: string) => Promise<void>;
};

/** The latest run, version or error card. A run card there is the run in progress. */
export const lastCard = (d: Pick<Demo, "chat">) => d.chat.findLast((m) => m.role === "run" || m.role === "version" || m.role === "error");

/** The error text of a run or export whose job is gone (the app quit, or the demo was copied mid-run). */
export const interrupted = (job: { kind: JobKind; version: number }) =>
  `${job.kind === "export" ? `Exporting v${job.version} in 4K` : `${job.kind === "make" ? "Making" : "Rendering"} v${job.version}`} was interrupted.`;

/** The agent's CLI as last detected (Claude Code is `cli`, the saved key it always had). */
export const agentCli = (s: Pick<State, "cli" | "codex">, agent: Agent) => (agent === "codex" ? s.codex : s.cli);
/** Some agent is connected: app pages open (SetupGate) and the shell shows. */
export const hasAgent = (s: Pick<State, "cli" | "codex">) => AGENTS.some((a) => !!agentCli(s, a.id));

/** A running export card of `version`: its 4K can't be exported again until it ends. */
export const exportingNow = (d: Pick<Demo, "chat">, version: number) => d.chat.some((m) => m.role === "export" && m.status === "running" && m.version === version);

/** The track new demos start with: the default unless it names a removed (or gone) track, then DEFAULT_OPTIONS.music. */
export const defaultMusic = (s: Pick<State, "defaultMusic" | "tracks">): Music => {
  const m = s.defaultMusic;
  return m && (!isUserTrack(m) || s.tracks.some((t) => t.id === m && !t.removed)) ? m : DEFAULT_OPTIONS.music;
};

/** A user style that can be picked: not deleted, with a finished pass and no pass in progress (or failed) on it. */
export const styleReady = (s: UserStyle) => !s.removed && s.pass >= 1 && !s.run;

/** About how many minutes a style's pass has left: 40 (a refine: 15) minus the minutes since it started, at least 1. */
export const minutesLeft = (run: NonNullable<UserStyle["run"]>) => Math.max(1, (run.pass > 1 ? 15 : 40) - Math.floor((Date.now() - run.startedAt) / 60_000));

/** The styles of demos with a version, by their latest version's time, newest first, each once. Ids no longer in
 * STYLES and user styles that aren't ready are skipped (styleOf would show them as a second Walkthrough). */
export const recentStyles = (demos: Demo[], mine: UserStyle[]): Style[] => [
  ...new Set(
    demos
      .filter((d) => d.versions.length && (isUserStyle(d.style) ? mine.some((s) => s.id === d.style && styleReady(s)) : STYLES.some((s) => s.id === d.style)))
      .sort((a, b) => b.versions.at(-1)!.createdAt - a.versions.at(-1)!.createdAt)
      .map((d) => d.style),
  ),
];

/** A track's name: a bundled one's label, or the user's name for one of theirs. */
export const musicName = (m: Music, tracks: UserTrack[]) => (isUserTrack(m) ? (tracks.find((t) => t.id === m)?.name ?? "Removed track") : trackLabel(m));

/** "Error invoking remote method 'music:add': Error: Couldn't read…" → "Couldn't read…" */
export const reason = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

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
  /** The remembered model (a Claude one: the newest of its family) if its agent is installed, else the newest Opus when Claude Code is, else Codex's recommended one. */
  const startModel = (): Model => {
    const s = get();
    const cli = s.model && agentCli(s, modelAgent(s.model));
    if (s.model && cli) return currentModel(s.model, cli);
    const agent = s.cli || !s.codex ? "claude" : "codex";
    return recommendedModel(agent, agentCli(s, agent));
  };
  const newDemo = (projectId: Id, now = Date.now()): Demo => ({
    id: uid(),
    projectId,
    name: demoName(projectId),
    model: startModel(),
    effort: get().effort ?? DEFAULT_EFFORT,
    style: DEFAULT_STYLE,
    options: { ...DEFAULT_OPTIONS, music: defaultMusic(get()), frame: DEFAULT_FRAME[DEFAULT_STYLE] },
    changed: [],
    tab: "audio",
    chat: [],
    versions: [],
    createdAt: now,
    updatedAt: now,
  });
  // A copy never inherits a run or an export in progress: its job reports to the original.
  // A run in progress stays with the original: the copy shows it interrupted, with Try again. So does an export.
  const copyDemo = (d: Demo, projectId: Id, name = d.name): Demo => {
    const run = pendingRun(d);
    const ended = d.chat.map((m): ChatMessage => (m.role === "export" && m.status === "running" ? { ...m, status: "error", text: interrupted({ kind: "export", version: m.version }) } : m));
    const chat: ChatMessage[] = run
      ? [...ended.map((m) => (m === run ? { ...run, steps: run.steps.filter((x) => x.done) } : m)), { id: uid(), role: "error", version: run.version, text: interrupted(run), message: run.message }]
      : ended;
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
  /** Changes the demo's export card `runId` while it's running; an ended one stays as it is. */
  const patchExport = (id: Id, runId: Id, change: Partial<ExportCard>) =>
    patch(id, (d) =>
      d.chat.some((m) => m.id === runId && m.role === "export" && m.status === "running") ? { chat: d.chat.map((m) => (m.id === runId && m.role === "export" ? { ...m, ...change } : m)) } : {},
    );

  return {
    hydrated: false,
    projects: [],
    demos: [],
    cli: null,
    codex: null,
    model: null,
    effort: null,
    stopping: [],
    tracks: [],
    imports: [],
    framePicked: [],
    defaultMusic: null,
    favoriteStyles: [],
    userStyles: [],
    styleBrowser: null,
    connectCli: (found) => set({ cli: found.claude, codex: found.codex }),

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

    setModel: (id, model) => {
      set({ model });
      patch(id, () => ({ model }));
    },

    setEffort: (id, effort) => {
      set({ effort });
      patch(id, () => ({ effort }));
    },

    setStyle: (id, style) =>
      patch(id, (d) => (d.versions.length || pendingRun(d) || d.style === style ? {} : { style, options: { ...d.options, frame: frameOf({}, style) } })),

    // Picking the value that's already set isn't an edit.
    setOptions: (id, change, key) => {
      // Any pick counts, even of the frame it already has (the sample still shows the choice).
      if (key === "frame") set((s) => (s.framePicked.includes(id) ? {} : { framePicked: [...s.framePicked, id] }));
      patch(id, (d) => {
        if (Object.entries(change).every(([k, v]) => d.options[k as keyof Options] === v)) return {};
        const options = { ...d.options, ...change };
        // The Laptop needs a wide video: 9:16 switches to the style's frame, and the pill says so.
        const fellBack = !frameFits(frameOf(options, d.style), options.format);
        if (fellBack) options.frame = frameOf({}, d.style);
        const changed = [...new Set<OptionKey>([...d.changed, key, ...(fellBack ? (["frame"] as const) : [])])];
        return { options, changed };
      });
    },

    addUserMessage: (id, text, images = []) => {
      const d = find(id);
      if (!d) return null;
      // The frame always goes, resolved: a demo saved before frames may have none.
      const options = { ...d.options, frame: frameOf(d.options, d.style) };
      const m: UserMessage = { id: uid(), role: "user", text, options, changed: d.changed, ...(d.versions.length ? {} : { style: d.style }), ...(images.length ? { images } : {}) };
      patch(id, (x) => ({ chat: [...x.chat, m], changed: [] }));
      return m;
    },

    startRun: (id, kind, version, message) => {
      const runId = uid();
      patch(id, (d) => ({ chat: [...d.chat, { id: runId, role: "run", kind, version, steps: [], message }] }));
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

    startExport: (id, version) => {
      const runId = uid();
      patch(id, (d) => ({ chat: [...d.chat, { id: runId, role: "export", version, status: "running", steps: [] }] }));
      return runId;
    },

    setExportSteps: (id, runId, steps) => patchExport(id, runId, { steps }),

    endExport: (id, runId, end) => {
      patchExport(id, runId, end);
      get().setStopping(runId, false);
    },

    addMusic: async (files) => {
      const items = files.map((f): MusicImport => ({ key: uid(), name: f.name, error: null }));
      set((s) => ({ imports: [...s.imports, ...items] }));
      const added: UserTrack[] = [];
      for (const [i, f] of files.entries()) {
        const { key } = items[i];
        try {
          const t = await api.music.add({ name: f.name, data: await f.arrayBuffer() });
          set((s) => ({ tracks: [...s.tracks, t], imports: s.imports.filter((x) => x.key !== key) }));
          added.push(t);
        } catch (e) {
          const error = reason(e);
          set((s) => ({ imports: s.imports.map((x) => (x.key === key ? { ...x, error } : x)) }));
        }
      }
      return added;
    },

    dismissImport: (key) => set((s) => ({ imports: s.imports.filter((x) => x.key !== key) })),

    renameMusic: async (id, name) => {
      if (!name.trim()) return;
      const t = await api.music.rename(id, name);
      set((s) => ({ tracks: s.tracks.map((x) => (x.id === id ? t : x)) }));
    },

    removeMusic: async (id) => {
      await api.music.remove(id);
      // Main may have deleted the row too (no demo picks it).
      const tracks = await api.music.list();
      set((s) => ({ tracks, defaultMusic: s.defaultMusic === id ? null : s.defaultMusic }));
    },

    setDefaultMusic: (music) => set({ defaultMusic: music }),

    toggleFavoriteStyle: (style) =>
      set((s) => ({ favoriteStyles: s.favoriteStyles.includes(style) ? s.favoriteStyles.filter((x) => x !== style) : [...s.favoriteStyles, style] })),

    openStyleBrowser: (at) => set({ styleBrowser: at }),
    closeStyleBrowser: () => set({ styleBrowser: null }),

    loadStyles: async () => set({ userStyles: await api.styles.list() }),

    setStyleRun: (id, runId, change) =>
      set((s) => ({ userStyles: s.userStyles.map((x) => (x.id === id && x.run?.runId === runId ? { ...x, run: { ...x.run, ...change } } : x)) })),

    putStyle: (style) => set((s) => ({ userStyles: s.userStyles.some((x) => x.id === style.id) ? s.userStyles.map((x) => (x.id === style.id ? style : x)) : [...s.userStyles, style] })),

    renameStyle: async (id, label, short) => get().putStyle(await api.styles.rename(id, { label, short })),

    removeStyle: async (id) => {
      await api.styles.remove(id);
      // Main may have deleted the row too (no demo uses it); a star on it goes.
      await get().loadStyles();
      set((s) => ({ favoriteStyles: s.favoriteStyles.filter((x) => x !== id) }));
    },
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
