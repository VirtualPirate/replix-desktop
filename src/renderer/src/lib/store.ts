import { useMemo } from "react";
import { create } from "zustand";
import type { Analysis, Brief, ChatCard, ChatMessage, Cli, Defaults, Demo, DemoWatch, JobKind, LogLine, Phase, ProductView, ProjectRecord, ProtectedItem, Scene, SceneCore, SceneFx, ToolsTab, Version, VideoSettings } from "@shared/types";
import type { RenderResult, StoryboardOp } from "@shared/ipc";
import { makeScene, shortTitle, uid } from "./storyboard";

// One store for the whole app. Projects, demos and settings are saved to the
// SQLite database in the main process by lib/db-sync.ts (domain types: @shared/types).
// A project is one product: its code and what Replix understood about it.
// A project has demos; each demo is one workspace (/p/[id]/d/[demoId])
// driven by `demo.phase`, with saved versions of the rendered video.
// Chat, canvas and tools panel all call the same actions, so they agree.

export const defaultVideoSettings: VideoSettings = {
  voice: "ava",
  voiceFile: null,
  speed: "1",
  tone: "friendly",
  music: "soft-focus",
  musicFile: null,
  musicVolume: 30,
  narrationVolume: 80,
  duckMusic: true,
  soundEffects: "auto",
  captions: true,
  captionPreset: "minimal",
  captionFont: "sans",
  captionWeight: 500,
  captionCase: "normal",
  captionFill: "none",
  captionFillColor: "#000000",
  captionFillOpacity: 60,
  captionSize: 28,
  captionPosition: "bottom",
  captionX: 0,
  captionY: 0,
  captionColor: "#ffffff",
  subtitlesFile: null,
  brand: "none",
  logoFile: null,
  logoUrl: null,
};

export const voiceNames: Record<VideoSettings["voice"], string> = {
  ava: "Ava",
  leo: "Leo",
  maya: "Maya",
  sam: "Sam",
  upload: "your voiceover",
  none: "no voice",
};

/**
 * What the workspace works with: a demo plus its project's product
 * understanding. `id` is the demo's id; `name` is the product's name.
 */
export type Workspace = Omit<Demo, "name"> & Pick<ProjectRecord, "name" | "appUrl" | "code" | "analysis" | "login"> & { demoName: string };

export type NewProjectInput = Pick<ProjectRecord, "appUrl" | "code"> & { name?: string };

type Id = string;
type State = {
  hydrated: boolean;
  projects: ProjectRecord[];
  demos: Demo[];
  /** The Claude Code CLI found on this computer (no accounts on desktop). */
  cli: Cli | null;
  connectCli: (cli: Cli) => void;
  defaults: Defaults;
  setDefaults: (patch: Partial<Defaults>) => void;

  // Projects (by project id)
  createProject: (input: NewProjectInput) => { projectId: string; demoId: string };
  renameProject: (id: Id, name: string) => void;
  duplicateProject: (id: Id) => string;
  setArchived: (id: Id, archived: boolean) => void;
  deleteProject: (id: Id) => void;
  toggleFeature: (id: Id, featureId: string, key: "starred" | "hidden") => void;

  // Demos (by demo id, except createDemo)
  createDemo: (projectId: Id) => string;
  renameDemo: (id: Id, name: string) => void;
  duplicateDemo: (id: Id) => string;
  deleteDemo: (id: Id) => void;
  /** Shows a saved version: its scenes and settings, in the done phase. */
  loadVersion: (id: Id, number: number) => void;
  /** Remembers the download and switches the canvas to the ready state. */
  markDownloaded: (id: Id, number: number) => void;
  showReady: (id: Id, ready: boolean) => void;
  setAccess: (id: Id, number: number, access: "private" | "link") => void;
  /** "Get other sizes": remembers the rendered mp4 of a size. */
  setVersionSize: (id: Id, number: number, sizeId: "9x16" | "1x1", path: string) => void;
  setWatch: (id: Id, patch: Partial<WatchState>) => void;
  /** The watched code changed in a way that affects a scene. Returns false when it's not news. */
  codeChanged: (id: Id, change: { sceneIndex: number; viewId: string; files: string[] }) => boolean;
  /** Approve: the re-transcribed view replaces the old one in the project's analysis. */
  replaceView: (projectId: Id, view: ProductView) => void;
  /** Renders `scenes` as a new version straight to the ready state (update, teaser). */
  startRender: (id: Id, scenes: Scene[], settings: VideoSettings, afterCreate: NonNullable<Demo["afterCreate"]>) => void;

  // Everything below is by demo id.
  addMessage: (id: Id, role: ChatMessage["role"], text: string, card?: ChatCard, msgId?: string) => void;
  /** Muted event line; repeated events with the same key update in place. */
  addEvent: (id: Id, key: string, text: string) => void;
  /** A job failed: rolls the phase back if needed and adds an error card with "Try again". */
  failJob: (id: Id, kind: JobKind, message: string) => void;

  /** The analyze job finished: by project, for every demo still reading the code. */
  completeAnalysis: (projectId: Id, analysis: Analysis, log: LogLine[]) => void;
  chooseLogin: (id: Id, mode: "once" | "test", email?: string) => void;
  setBrief: (id: Id, patch: Partial<Brief>, event?: string) => void;
  submitBrief: (id: Id, prompt: string) => void;
  /** The plan job finished. */
  setStoryboard: (id: Id, scenes: SceneCore[]) => void;

  selectScene: (id: Id, sceneId: string | null) => void;
  setTab: (id: Id, tab: ToolsTab) => void;
  updateScene: (id: Id, sceneId: string, patch: Partial<Omit<SceneCore, "fx">>, event?: string) => void;
  updateFx: (id: Id, sceneId: string, patch: Partial<SceneFx>, event?: string) => void;
  resetScene: (id: Id, sceneId: string) => void;
  /** Inserts a ready-made scene, selects it and opens the Scene tab. */
  addScene: (id: Id, atIndex: number, scene: Scene) => void;
  deleteScene: (id: Id, sceneId: string) => void;
  setScenes: (id: Id, scenes: Scene[], event?: string) => void;
  /** "Ask AI for another idea" came back. */
  applyIdea: (id: Id, sceneId: string, idea: Pick<SceneCore, "title" | "narration" | "fx">) => void;
  /** Storyboard edits from a chat reply, in order. `createVideo` is the caller's to run. */
  applyOps: (id: Id, ops: StoryboardOp[]) => void;

  updateSettings: (id: Id, patch: Partial<VideoSettings>, event?: string) => void;
  startCreating: (id: Id) => void;
  /** The film/render job finished: saves the next version with its video. */
  finishCreating: (id: Id, result: RenderResult & { protected?: ProtectedItem[] }) => void;
};

/** What the demo keeps while a code update waits for review. */
export type WatchState = DemoWatch;

function nameFromUrl(url: string) {
  try {
    const host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, "");
    const label = host.split(".")[0] ?? "Untitled";
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return "Untitled";
  }
}

const msg = (role: ChatMessage["role"], text: string, card?: ChatCard, key?: string): ChatMessage => ({ id: uid(), role, text, card, key });

/** "a 45 second tour" → 45, "1 minute" → 60, "45s" → 45; null when the prompt names no length (or a silly one). */
export function secondsIn(text: string): number | null {
  const m = /\b(\d{1,3}(?:\.\d)?)\s*-?\s*(s|secs?|seconds?|m|mins?|minutes?)\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]) * (/^m/i.test(m[2]) ? 60 : 1);
  return n >= 10 && n <= 180 ? Math.round(n) : null;
}

export const useStore = create<State>()((set, get) => {
  const find = (id: Id) => get().demos.find((d) => d.id === id);
  const projectOf = (id: Id) => get().projects.find((p) => p.id === find(id)?.projectId);
  const touchProject = (projects: ProjectRecord[], projectId: Id, change: Partial<ProjectRecord> = {}) =>
    projects.map((p) => (p.id === projectId ? { ...p, ...change, updatedAt: Date.now() } : p));
  /** Patch a demo (and bump its project's "updated" time). */
  const patch = (id: Id, fn: (d: Demo, project: ProjectRecord) => Partial<Demo>) =>
    set((s) => {
      const d = s.demos.find((x) => x.id === id);
      const project = d && s.projects.find((p) => p.id === d.projectId);
      if (!d || !project) return {};
      const change = fn(d, project);
      if (!Object.keys(change).length) return {};
      return { demos: s.demos.map((x) => (x.id === id ? { ...x, ...change, updatedAt: Date.now() } : x)), projects: touchProject(s.projects, project.id) };
    });
  const patchProject = (id: Id, fn: (p: ProjectRecord) => Partial<ProjectRecord>) =>
    set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...fn(p), updatedAt: Date.now() } : p)) }));
  const withEvent = (p: Demo, key: string, text?: string): ChatMessage[] => {
    if (!text) return p.chat;
    const last = p.chat[p.chat.length - 1];
    if (last?.role === "event" && last.key === key) return [...p.chat.slice(0, -1), { ...last, text }];
    return [...p.chat, msg("event", text, undefined, key)];
  };
  const sceneEdit = (p: Demo) => (p.phase === "done" ? { needsUpdate: true } : {});
  const newDemo = (projectId: Id, phase: Phase, chat: ChatMessage[], now = Date.now()): Demo => {
    const def = get().defaults;
    return {
      id: uid(),
      projectId,
      name: "Untitled demo",
      named: false,
      phase,
      createdAt: now,
      updatedAt: now,
      brief: { prompt: "", seconds: 60, format: def.format, purpose: "Product tour" },
      scenes: [],
      chat,
      settings: { ...defaultVideoSettings, voice: def.voice, captions: def.captions },
      selectedSceneId: null,
      tab: "scene",
      createStartedAt: null,
      needsUpdate: false,
      versions: [],
      version: null,
    };
  };
  const copyDemo = (d: Demo, projectId: Id, name = d.name): Demo => ({ ...structuredClone(d), id: uid(), projectId, name, updatedAt: Date.now() });
  /** "Your video is ready." once per version, with its card. */
  const readyMessage = (d: Demo, v: Version): ChatMessage[] =>
    d.chat.some((m) => m.key === `ready-${v.number}`) ? [] : [msg("ai", `Your video is ready. I've saved it as ${versionLabel(v)}.`, "ready", `ready-${v.number}`)];

  return {
    hydrated: false,
    projects: [],
    demos: [],
    cli: null,
    connectCli: (cli) => set({ cli }),
    defaults: { voice: "ava", format: "16:9", captions: true },
    setDefaults: (change) => set((s) => ({ defaults: { ...s.defaults, ...change } })),

    createProject: (input) => {
      const now = Date.now();
      const project: ProjectRecord = {
        id: uid(),
        name: input.name ?? (input.code.value || (input.appUrl ? nameFromUrl(input.appUrl) : "Untitled")),
        appUrl: input.appUrl,
        code: input.code,
        createdAt: now,
        updatedAt: now,
        analysis: null,
        login: { mode: null, email: "" },
        archived: false,
      };
      const demo = newDemo(project.id, "understanding", [msg("ai", "", "activity")], now);
      set((s) => ({ projects: [project, ...s.projects], demos: [demo, ...s.demos] }));
      return { projectId: project.id, demoId: demo.id };
    },

    renameProject: (id, name) => patchProject(id, () => ({ name: name.trim() || "Untitled" })),

    duplicateProject: (id) => {
      const src = get().projects.find((p) => p.id === id);
      if (!src) return "";
      const copy: ProjectRecord = { ...structuredClone(src), id: uid(), name: `${src.name} (copy)`, archived: false, createdAt: Date.now(), updatedAt: Date.now() };
      const demos = get().demos.filter((d) => d.projectId === id).map((d) => copyDemo(d, copy.id));
      set((s) => ({ projects: [copy, ...s.projects], demos: [...demos, ...s.demos] }));
      return copy.id;
    },

    setArchived: (id, archived) => patchProject(id, () => ({ archived })),

    deleteProject: (id) => set((s) => ({ projects: s.projects.filter((p) => p.id !== id), demos: s.demos.filter((d) => d.projectId !== id) })),

    toggleFeature: (id, featureId, key) =>
      patchProject(id, (p) => {
        if (!p.analysis) return {};
        return { analysis: { ...p.analysis, features: p.analysis.features.map((f) => (f.id === featureId ? { ...f, [key]: !f[key] } : f)) } };
      }),

    createDemo: (projectId) => {
      const project = get().projects.find((p) => p.id === projectId);
      if (!project) return "";
      const a = project.analysis;
      // The product is already understood, so a new demo starts at the brief.
      const demo = newDemo(projectId, "brief", [
        msg("event", a ? `Already understood ${project.name}: ${a.screens.length} screens, ${a.features.length} features` : `Using what I know about ${project.name}`),
        msg("ai", "What video do you want? Describe it, or start from one of these.", "brief"),
      ]);
      set((s) => ({ demos: [demo, ...s.demos], projects: touchProject(s.projects, projectId) }));
      return demo.id;
    },

    renameDemo: (id, name) => patch(id, () => ({ name: name.trim() || "Untitled demo", named: true })),

    duplicateDemo: (id) => {
      const d = find(id);
      if (!d) return "";
      const copy = { ...copyDemo(d, d.projectId, `${d.name} (copy)`), named: true };
      set((s) => ({ demos: [copy, ...s.demos], projects: touchProject(s.projects, d.projectId) }));
      return copy.id;
    },

    deleteDemo: (id) => {
      const d = find(id);
      set((s) => ({ demos: s.demos.filter((x) => x.id !== id), projects: d ? touchProject(s.projects, d.projectId) : s.projects }));
    },

    markDownloaded: (id, number) =>
      patch(id, (d) => {
        const v = d.versions.find((x) => x.number === number);
        if (!v) return {};
        const onScreen = d.version === number && d.phase === "done";
        return {
          versions: d.versions.map((x) => (x.number === number ? { ...x, downloadedAt: Date.now() } : x)),
          ...(onScreen ? { ready: true, chat: [...d.chat, ...readyMessage(d, v)] } : {}),
        };
      }),

    showReady: (id, ready) => patch(id, (d) => (d.phase === "done" && d.version && !!d.ready !== ready ? { ready } : {})),

    setAccess: (id, number, access) => patch(id, (d) => ({ versions: d.versions.map((v) => (v.number === number ? { ...v, access } : v)) })),

    setVersionSize: (id, number, sizeId, path) =>
      patch(id, (d) => ({ versions: d.versions.map((v) => (v.number === number ? { ...v, sizes: { ...v.sizes, [sizeId]: path } } : v)) })),

    setWatch: (id, change) =>
      patch(id, (d) => {
        const w: WatchState = d.watch ?? { on: false, since: null, changed: false, pending: false };
        // Turning watching on starts a fresh check.
        const restart = change.on === true && !w.on;
        return { watch: { ...w, ...change, ...(restart ? { since: Date.now(), changed: false, pending: false } : {}) } };
      }),

    codeChanged: (id, change) => {
      const d = find(id);
      if (!d?.watch?.on || d.watch.changed) return false;
      patch(id, (p) => ({
        watch: { ...p.watch!, changed: true, pending: true, sceneIndex: change.sceneIndex, viewId: change.viewId, changedFiles: change.files, updatedImage: undefined, updatedView: undefined } as WatchState,
        chat: [...p.chat, msg("ai", `Scene ${change.sceneIndex + 1} broke after your last change.`, "update")],
      }));
      return true;
    },

    replaceView: (projectId, view) =>
      patchProject(projectId, (p) => (p.analysis ? { analysis: { ...p.analysis, views: p.analysis.views.map((v) => (v.id === view.id ? view : v)) } } : {})),

    startRender: (id, scenes, settings, afterCreate) =>
      patch(id, (d) => ({
        scenes,
        settings: { ...settings },
        selectedSceneId: scenes[0]?.id ?? null,
        phase: "creating",
        createStartedAt: Date.now(),
        needsUpdate: false,
        basedOn: d.version,
        ready: false,
        afterCreate,
        chat: [...d.chat, msg("ai", "Creating your video", "creating")],
      })),

    loadVersion: (id, number) =>
      patch(id, (d) => {
        const v = d.versions.find((x) => x.number === number);
        if (!v || d.phase === "creating") return {};
        const scenes = structuredClone(v.scenes);
        return {
          scenes,
          settings: { ...v.settings },
          brief: v.format ? { ...d.brief, format: v.format } : d.brief,
          version: number,
          phase: "done",
          needsUpdate: false,
          basedOn: null,
          ready: !!v.downloadedAt,
          selectedSceneId: scenes[0]?.id ?? null,
          chat: withEvent(d, "version", `Showing version ${number}`),
        };
      }),

    addMessage: (id, role, text, card, msgId) => patch(id, (p) => ({ chat: [...p.chat, { ...msg(role, text, card), ...(msgId ? { id: msgId } : {}) }] })),
    addEvent: (id, key, text) => patch(id, (p) => ({ chat: withEvent(p, key, text) })),

    failJob: (id, kind, message) =>
      patch(id, (d) => {
        // key "update": "Try again" re-approves the code update (not a plain re-film).
        const error: ChatMessage = { ...msg("ai", message, "error", (kind === "film" || kind === "render") && d.afterCreate?.note ? "update" : undefined), retry: kind };
        if (d.phase !== "creating" || (kind !== "film" && kind !== "render")) return { chat: [...d.chat, error] };
        // Back to where creating started: the storyboard, or the version on screen.
        const v = d.versions.find((x) => x.number === d.version);
        const back: Partial<Demo> = { createStartedAt: null, afterCreate: null, chat: [...d.chat, error] };
        if (!v) return { ...back, phase: "storyboard" };
        // Update/teaser replaced the scenes: show the version again (in its ready state, where they started).
        if (d.afterCreate) {
          const scenes = structuredClone(v.scenes);
          return {
            ...back,
            phase: "done",
            scenes,
            settings: { ...v.settings },
            selectedSceneId: scenes[0]?.id ?? null,
            needsUpdate: false,
            basedOn: null,
            ready: true,
            watch: d.afterCreate.note && d.watch ? { ...d.watch, pending: true } : d.watch,
          };
        }
        return { ...back, phase: "done", needsUpdate: true };
      }),

    completeAnalysis: (projectId, analysis, log) => {
      const project = get().projects.find((p) => p.id === projectId);
      if (!project) return;
      patchProject(projectId, () => ({ analysis, name: analysis.productName, analysisLog: log.map((l) => ({ ...l, state: "done" as const })) }));
      const found = `This is ${analysis.productName}. I found ${analysis.screens.length} screens and ${analysis.features.length} features. Tell me if there’s anything I should focus on.`;
      for (const d of get().demos.filter((x) => x.projectId === projectId && x.phase === "understanding")) {
        patch(d.id, (p) => ({
          phase: analysis.hasLogin ? "login" : "brief",
          chat: [
            ...p.chat,
            msg("ai", found),
            analysis.hasLogin ? msg("ai", `How should Replix sign in to ${analysis.productName}?`, "login") : msg("ai", "What video do you want? Describe it, or start from one of these.", "brief"),
          ],
        }));
      }
    },

    chooseLogin: (id, mode, email) => {
      const project = projectOf(id);
      if (!project || find(id)?.phase !== "login") return;
      patchProject(project.id, () => ({ login: { mode, email: email ?? "" } }));
      patch(id, (p) => {
        const label = mode === "once" ? "I'll sign in once" : `Use a test account${email ? ` (${email})` : ""}`;
        return {
          phase: "brief",
          chat: [
            ...p.chat,
            msg("user", label),
            msg(
              "ai",
              mode === "once"
                ? "Great. Replix films the signed-in screens straight from your code, so you won't have to sign in while it films."
                : "Saved. The video shows that account as the signed-in user.",
            ),
            msg("ai", "What video do you want? Describe it, or start from one of these.", "brief"),
          ],
        };
      });
    },

    setBrief: (id, change, event) =>
      // A new format after it's done needs a new render (the mp4 on screen keeps its own).
      patch(id, (p) => ({ brief: { ...p.brief, ...change }, chat: withEvent(p, `brief-${Object.keys(change)[0]}`, event), ...(change.format && change.format !== p.brief.format ? sceneEdit(p) : {}) })),

    submitBrief: (id, prompt) =>
      patch(id, (p) =>
        p.phase !== "brief"
          ? {}
          : {
              // A length written in the prompt ("a 45 second tour") wins over the Length chip.
              brief: { ...p.brief, prompt, seconds: secondsIn(prompt) ?? p.brief.seconds },
              chat: [...p.chat, msg("user", prompt)],
              // Name the demo after what it's about, e.g. "Launch teaser".
              ...(p.named ? {} : { name: shortTitle(prompt.replace(/\s*·\s*\d+s$/, "")) || p.name, named: true }),
            },
      ),

    setStoryboard: (id, cores) =>
      patch(id, (p) => {
        if (p.phase !== "brief") return {};
        const scenes = cores.map(makeScene);
        return {
          phase: "storyboard",
          scenes,
          selectedSceneId: scenes[0]?.id ?? null,
          tab: "scene",
          chat: [...p.chat, msg("ai", "Here's your storyboard.", "storyboard")],
        };
      }),

    selectScene: (id, sceneId) => patch(id, (p) => ({ selectedSceneId: sceneId, tab: sceneId ? "scene" : p.tab })),
    setTab: (id, tab) => patch(id, () => ({ tab })),

    updateScene: (id, sceneId, change, event) =>
      patch(id, (p, project) => ({
        scenes: p.scenes.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                ...change,
                // A new screen has different elements, so aim at its default one.
                fx:
                  change.screen && change.screen !== s.screen
                    ? { ...s.fx, focusMode: "auto" as const, target: project.analysis?.views.find((v) => v.id === change.screen)?.defaultTarget ?? s.fx.target }
                    : s.fx,
                touched: [...new Set([...s.touched, ...Object.keys(change)])],
              }
            : s,
        ),
        chat: withEvent(p, `scene-${sceneId}-${Object.keys(change).join()}`, event),
        ...sceneEdit(p),
      })),

    updateFx: (id, sceneId, change, event) =>
      patch(id, (p) => ({
        scenes: p.scenes.map((s) =>
          s.id === sceneId
            ? { ...s, fx: { ...s.fx, ...change }, touched: [...new Set([...s.touched, ...Object.keys(change).map((k) => `fx.${k}`)])] }
            : s,
        ),
        chat: withEvent(p, `fx-${sceneId}-${Object.keys(change).join()}`, event),
        ...sceneEdit(p),
      })),

    resetScene: (id, sceneId) =>
      patch(id, (p) => {
        const i = p.scenes.findIndex((s) => s.id === sceneId);
        if (i < 0) return {};
        const s = p.scenes[i];
        return {
          scenes: p.scenes.map((x) => (x.id === sceneId ? { ...x, ...structuredClone(s.defaults), touched: [] } : x)),
          chat: withEvent(p, `reset-${sceneId}`, `You reset scene ${i + 1}`),
          ...sceneEdit(p),
        };
      }),

    addScene: (id, atIndex, scene) =>
      patch(id, (p) => {
        const at = Math.max(0, Math.min(atIndex, p.scenes.length));
        const scenes = [...p.scenes];
        scenes.splice(at, 0, scene);
        return { scenes, selectedSceneId: scene.id, tab: "scene", chat: withEvent(p, `add-${scene.id}`, `You added scene ${at + 1}: ${scene.title}`), ...sceneEdit(p) };
      }),

    deleteScene: (id, sceneId) =>
      patch(id, (p) => {
        const i = p.scenes.findIndex((s) => s.id === sceneId);
        if (i < 0 || p.scenes.length <= 1) return {};
        const scenes = p.scenes.filter((s) => s.id !== sceneId);
        return {
          scenes,
          selectedSceneId: p.selectedSceneId === sceneId ? (scenes[Math.max(0, i - 1)]?.id ?? null) : p.selectedSceneId,
          chat: withEvent(p, `del-${sceneId}`, `You deleted scene ${i + 1}: ${p.scenes[i].title}`),
          ...sceneEdit(p),
        };
      }),

    setScenes: (id, scenes, event) => patch(id, (p) => ({ scenes, chat: withEvent(p, `order-${uid()}`, event), ...sceneEdit(p) })),

    applyIdea: (id, sceneId, idea) =>
      patch(id, (p) => {
        const i = p.scenes.findIndex((s) => s.id === sceneId);
        if (i < 0) return {};
        return {
          scenes: p.scenes.map((s) => (s.id === sceneId ? { ...s, ...idea, touched: [...new Set([...s.touched, "title", "narration"])] } : s)),
          chat: [...p.chat, msg("ai", `New idea for scene ${i + 1}: "${idea.title}".`)],
          ...sceneEdit(p),
        };
      }),

    // One patch for the whole reply, so the storyboard changes at once.
    applyOps: (id, ops) =>
      patch(id, (p) => {
        // A render has the storyboard it started with; edits now would be lost or mislabel the version.
        if (p.phase === "creating") return {};
        let scenes = [...p.scenes];
        let settings = p.settings;
        let selected = p.selectedSceneId;
        for (const op of ops) {
          if (op.op === "updateScene" && scenes[op.index]) {
            const s = scenes[op.index];
            scenes[op.index] = { ...s, ...op.patch, touched: [...new Set([...s.touched, ...Object.keys(op.patch)])] };
          } else if (op.op === "updateFx" && scenes[op.index]) {
            const s = scenes[op.index];
            scenes[op.index] = { ...s, fx: { ...s.fx, ...op.patch }, touched: [...new Set([...s.touched, ...Object.keys(op.patch).map((k) => `fx.${k}`)])] };
          } else if (op.op === "addScene") {
            const scene = makeScene(op.scene);
            scenes.splice(Math.max(0, Math.min(op.at, scenes.length)), 0, scene);
            selected = scene.id;
          } else if (op.op === "deleteScene" && scenes[op.index] && scenes.length > 1) {
            scenes = scenes.filter((_, i) => i !== op.index);
          } else if (op.op === "moveScene" && scenes[op.from] && scenes[op.to]) {
            const [s] = scenes.splice(op.from, 1);
            scenes.splice(op.to, 0, s);
          } else if (op.op === "updateSettings") {
            settings = { ...settings, ...op.patch };
          }
        }
        if (!scenes.some((s) => s.id === selected)) selected = scenes[0]?.id ?? null;
        const changed = scenes.some((s, i) => s !== p.scenes[i]) || scenes.length !== p.scenes.length || settings !== p.settings;
        return changed ? { scenes, settings, selectedSceneId: selected, ...sceneEdit(p) } : {};
      }),

    updateSettings: (id, change, event) =>
      // The rendered video has these settings baked in, so changing them after it's done needs an update.
      patch(id, (p) => ({ settings: { ...p.settings, ...change }, chat: withEvent(p, `settings-${Object.keys(change).join()}`, event), ...sceneEdit(p) })),

    startCreating: (id) =>
      patch(id, (p) =>
        p.scenes.length === 0 || p.phase === "creating"
          ? {}
          : { phase: "creating", createStartedAt: Date.now(), needsUpdate: false, ready: false, afterCreate: null, chat: [...p.chat, msg("ai", "Creating your video", "creating")] },
      ),

    // Every render is saved as a new version on top; older ones stay as they were.
    finishCreating: (id, r) =>
      patch(id, (p) => {
        if (p.phase !== "creating") return {};
        const number = Math.max(0, ...p.versions.map((v) => v.number)) + 1;
        const after = p.afterCreate;
        const version: Version = {
          number,
          scenes: structuredClone(p.scenes),
          settings: { ...p.settings },
          format: p.brief.format,
          createdAt: Date.now(),
          video: r.video,
          thumb: r.thumb,
          duration: r.duration,
          ...(r.protected ? { protected: r.protected } : {}),
          ...(after?.name ? { name: after.name } : {}),
        };
        const base = { phase: "done" as const, versions: [...p.versions, version], version: number, basedOn: null, needsUpdate: false, createStartedAt: null };
        if (after)
          return {
            ...base,
            ready: true,
            afterCreate: null,
            chat: [...p.chat, ...(after.note ? [msg("event", `${after.note} ${versionLabel(version)}.`)] : []), ...readyMessage(p, version)],
          };
        return {
          ...base,
          chat:
            number === 1
              ? [...p.chat, msg("ai", "Your video is ready. Ask me for changes, or adjust anything on the right.", "video")]
              : [...p.chat, msg("event", `Created version ${number}`)],
        };
      }),
  };
});

export const useProject = (id: string | undefined) => useStore((s) => (id ? s.projects.find((p) => p.id === id) : undefined));
export const useDemo = (id: string | undefined) => useStore((s) => (id ? s.demos.find((d) => d.id === id) : undefined));

/** The demo merged with its project's understanding, for the workspace. */
export function useWorkspace(demoId: string | undefined): Workspace | undefined {
  const demo = useDemo(demoId);
  const project = useProject(demo?.projectId);
  return useMemo(
    () =>
      demo && project
        ? { ...demo, demoName: demo.name, name: project.name, appUrl: project.appUrl, code: project.code, analysis: project.analysis, login: project.login }
        : undefined,
    [demo, project],
  );
}

export const latestVersion = (d: Pick<Demo, "versions">) => d.versions.reduce<Version | null>((a, v) => (!a || v.number > a.number ? v : a), null);

/** "Version 2", or the version's own name ("15s teaser"). */
export const versionLabel = (v: Pick<Version, "number" | "name">) => v.name ?? `Version ${v.number}`;

/** "acme-launch-video-v2.mp4" */
export function videoFileName(projectName: string, demoName: string, version: number | null) {
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${[slug(projectName), slug(demoName)].filter(Boolean).join("-")}${version ? `-v${version}` : ""}.mp4`;
}

// Where the project's code or app came from, for display.
export function sourceLabel(p: Pick<ProjectRecord, "appUrl" | "code">) {
  const { source, value, fileCount } = p.code;
  if (source === "folder") return `${value}${fileCount ? ` · ${fileCount} files` : ""}`;
  if (source && value) return value;
  return p.appUrl.replace(/^https?:\/\//, "") || "Your product";
}

export const fileCountFor = (p: Pick<ProjectRecord, "code"> & { analysis?: ProjectRecord["analysis"] }) => p.analysis?.fileCount || p.code.fileCount || 0;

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
