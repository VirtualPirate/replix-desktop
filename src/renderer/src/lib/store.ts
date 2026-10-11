import { useMemo } from "react";
import { create } from "zustand";
import type { Brief, ChatCard, ChatMessage, Cli, Defaults, Demo, DemoWatch, Phase, ProjectRecord, Scene, SceneCore, SceneFx, ToolsTab, Version, VideoSettings } from "@shared/types";
import { createTasklyAnalysis, defaultTarget } from "./taskly";
import {
  alternativeFor,
  clampDuration,
  formatTime,
  generateScenes,
  sceneFromScreen,
  shortTitle,
  totalDuration,
  uid,
} from "./storyboard";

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
  setWatch: (id: Id, patch: Partial<Pick<DemoWatch, "on">>) => void;
  /** Mock: the watched code changed in a way that affects a scene. */
  codeChanged: (id: Id) => void;
  /** New version from the one on screen with the changed scene updated; renders, then the ready state. */
  approveUpdate: (id: Id) => void;
  /** New "15s teaser" version from the one on screen; renders, then the ready state. */
  makeTeaser: (id: Id) => void;

  // Everything below is by demo id.
  addMessage: (id: Id, role: ChatMessage["role"], text: string, card?: ChatCard) => void;
  /** Muted event line; repeated events with the same key update in place. */
  addEvent: (id: Id, key: string, text: string) => void;

  completeAnalysis: (id: Id) => void;
  askLogin: (id: Id) => void;
  chooseLogin: (id: Id, mode: "once" | "test", email?: string) => void;
  setBrief: (id: Id, patch: Partial<Brief>, event?: string) => void;
  submitBrief: (id: Id, prompt: string) => void;
  buildStoryboard: (id: Id) => void;

  selectScene: (id: Id, sceneId: string | null) => void;
  setTab: (id: Id, tab: ToolsTab) => void;
  updateScene: (id: Id, sceneId: string, patch: Partial<Omit<SceneCore, "fx">>, event?: string) => void;
  updateFx: (id: Id, sceneId: string, patch: Partial<SceneFx>, event?: string) => void;
  resetScene: (id: Id, sceneId: string) => void;
  /** Inserts a ready-made scene, selects it and opens the Scene tab. */
  addScene: (id: Id, atIndex: number, scene: Scene) => void;
  deleteScene: (id: Id, sceneId: string) => void;
  setScenes: (id: Id, scenes: Scene[], event?: string) => void;
  reimagineScene: (id: Id, sceneId: string) => void;

  updateSettings: (id: Id, patch: Partial<VideoSettings>, event?: string) => void;
  startCreating: (id: Id) => void;
  finishCreating: (id: Id) => void;

  /** Mock AI: keyword commands in the composer. Returns the reply. */
  runCommand: (id: Id, text: string) => string;
};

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
  /** Render `scenes` as a new version, then open its ready state. */
  const renderToReady = (d: Demo, scenes: Scene[], afterCreate: NonNullable<Demo["afterCreate"]>): Partial<Demo> => ({
    scenes,
    selectedSceneId: scenes[0]?.id ?? null,
    phase: "creating",
    createStartedAt: Date.now(),
    needsUpdate: false,
    basedOn: d.version,
    ready: false,
    afterCreate,
    chat: [...d.chat, msg("ai", "Creating your video", "creating")],
  });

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
        name: input.name ?? (input.appUrl ? nameFromUrl(input.appUrl) : "Untitled"),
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

    setWatch: (id, change) =>
      patch(id, (d) => {
        const w: DemoWatch = d.watch ?? { on: false, since: null, changed: false, pending: false };
        // Turning watching on starts a fresh check.
        const restart = change.on === true && !w.on;
        return { watch: { ...w, ...change, ...(restart ? { since: Date.now(), changed: false } : {}) } };
      }),


    codeChanged: (id) =>
      patch(id, (d) => {
        if (!d.watch?.on || d.watch.changed) return {};
        const n = updateSceneIndex(d.scenes) + 1;
        return {
          watch: { ...d.watch, changed: true, pending: true },
          chat: [...d.chat, msg("ai", `Scene ${n} broke after your last change.`, "update")],
        };
      }),

    approveUpdate: (id) =>
      patch(id, (d) => {
        const v = d.versions.find((x) => x.number === d.version);
        if (!v || d.phase === "creating") return {};
        const scenes = structuredClone(v.scenes);
        const i = updateSceneIndex(scenes);
        if (scenes[i]) scenes[i] = { ...scenes[i], screen: "board", updated: true };
        return { ...renderToReady(d, scenes, { note: `Updated scene ${i + 1} and saved` }), settings: { ...v.settings }, watch: d.watch ? { ...d.watch, pending: false } : d.watch };
      }),

    makeTeaser: (id) =>
      patch(id, (d) => {
        const v = d.versions.find((x) => x.number === d.version);
        if (!v || d.phase === "creating") return {};
        return { ...renderToReady(d, fitToSeconds(structuredClone(v.scenes), TEASER_S), { name: `${TEASER_S}s teaser` }), settings: { ...v.settings } };
      }),

    loadVersion: (id, number) =>
      patch(id, (d) => {
        const v = d.versions.find((x) => x.number === number);
        if (!v || d.phase === "creating") return {};
        const scenes = structuredClone(v.scenes);
        return {
          scenes,
          settings: { ...v.settings },
          version: number,
          phase: "done",
          needsUpdate: false,
          basedOn: null,
          ready: !!v.downloadedAt,
          selectedSceneId: scenes[0]?.id ?? null,
          chat: withEvent(d, "version", `Showing version ${number}`),
        };
      }),

    addMessage: (id, role, text, card) => patch(id, (p) => ({ chat: [...p.chat, msg(role, text, card)] })),
    addEvent: (id, key, text) => patch(id, (p) => ({ chat: withEvent(p, key, text) })),

    completeAnalysis: (id) => {
      const project = projectOf(id);
      if (!project || project.analysis) return;
      const analysis = createTasklyAnalysis();
      patchProject(project.id, () => ({ analysis, name: analysis.productName }));
      patch(id, (p) => {
        return {
          chat: [
            ...p.chat,
            msg(
              "ai",
              `This is ${analysis.productName}. I found ${analysis.screens.length} screens and ${analysis.features.length} features. Tell me if there’s anything I should focus on.`,
            ),
          ],
        };
      });
    },

    askLogin: (id) =>
      patch(id, (p, project) =>
        p.phase !== "understanding" ? {} : { phase: "login", chat: [...p.chat, msg("ai", `How should Replix sign in to ${project.name}?`, "login")] },
      ),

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
                ? "Great. A browser window will open for you to sign in when filming starts."
                : "Saved. I'll use that account while filming.",
            ),
            msg("ai", "What video do you want? Describe it, or start from one of these.", "brief"),
          ],
        };
      });
    },

    setBrief: (id, change, event) =>
      patch(id, (p) => ({ brief: { ...p.brief, ...change }, chat: withEvent(p, `brief-${Object.keys(change)[0]}`, event) })),

    submitBrief: (id, prompt) =>
      patch(id, (p) =>
        p.phase !== "brief"
          ? {}
          : {
              brief: { ...p.brief, prompt },
              chat: [...p.chat, msg("user", prompt)],
              // Name the demo after what it's about, e.g. "Launch teaser".
              ...(p.named ? {} : { name: shortTitle(prompt.replace(/\s*·\s*\d+s$/, "")) || p.name, named: true }),
            },
      ),

    buildStoryboard: (id) =>
      patch(id, (p) => {
        const scenes = generateScenes(p.brief.prompt, p.brief.seconds);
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
      patch(id, (p) => ({
        scenes: p.scenes.map((s) =>
          s.id === sceneId
            ? {
                ...s,
                ...change,
                // A new screen has different elements, so aim at its default one.
                fx: change.screen && change.screen !== s.screen ? { ...s.fx, focusMode: "auto" as const, target: defaultTarget[change.screen] } : s.fx,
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

    reimagineScene: (id, sceneId) =>
      patch(id, (p) => {
        const i = p.scenes.findIndex((s) => s.id === sceneId);
        if (i < 0) return {};
        const alt = alternativeFor(p.scenes[i]);
        return {
          scenes: p.scenes.map((s) => (s.id === sceneId ? { ...s, ...alt } : s)),
          chat: [...p.chat, msg("ai", `New idea for scene ${i + 1}: "${alt.title}".`)],
          ...sceneEdit(p),
        };
      }),

    updateSettings: (id, change, event) =>
      patch(id, (p) => ({ settings: { ...p.settings, ...change }, chat: withEvent(p, `settings-${Object.keys(change).join()}`, event) })),

    startCreating: (id) =>
      patch(id, (p) =>
        p.scenes.length === 0
          ? {}
          : { phase: "creating", createStartedAt: Date.now(), needsUpdate: false, chat: [...p.chat, msg("ai", "Creating your video", "creating")] },
      ),

    // Every render is saved as a new version on top; older ones stay as they were.
    finishCreating: (id) =>
      patch(id, (p) => {
        if (p.phase !== "creating") return {};
        const number = Math.max(0, ...p.versions.map((v) => v.number)) + 1;
        const after = p.afterCreate;
        const version: Version = { number, scenes: structuredClone(p.scenes), settings: { ...p.settings }, createdAt: Date.now(), ...(after?.name ? { name: after.name } : {}) };
        if (after)
          return {
            phase: "done",
            versions: [...p.versions, version],
            version: number,
            basedOn: null,
            needsUpdate: false,
            ready: true,
            afterCreate: null,
            chat: [...p.chat, ...(after.note ? [msg("event", `${after.note} ${versionLabel(version)}.`)] : []), ...readyMessage(p, version)],
          };
        return {
          phase: "done",
          versions: [...p.versions, version],
          version: number,
          basedOn: null,
          needsUpdate: false,
          chat:
            number === 1
              ? [...p.chat, msg("ai", "Your video is ready. Ask me for changes, or adjust anything on the right.", "video")]
              : [...p.chat, msg("event", `Created version ${number}`)],
        };
      }),

    runCommand: (id, raw) => {
      const p = find(id);
      if (!p) return "";
      const t = raw.toLowerCase();
      const s = get();
      const n = (re: RegExp) => {
        const m = t.match(re);
        return m ? Number(m[1]) : NaN;
      };
      if (/\bshorter\b/.test(t) && p.scenes.length > 1) {
        const last = p.scenes[p.scenes.length - 1];
        s.setScenes(id, p.scenes.slice(0, -1));
        return `Done. I removed "${last.title}". The video is now ${formatTime(totalDuration(p.scenes.slice(0, -1)))}.`;
      }
      if (/\blonger\b/.test(t)) {
        p.scenes.forEach((sc) => s.updateScene(id, sc.id, { duration: clampDuration(sc.duration + 2) }));
        return `Every scene is 2 seconds longer. The video is now ${formatTime(totalDuration(p.scenes.map((sc) => ({ duration: clampDuration(sc.duration + 2) }))))}.`;
      }
      const rm = n(/remove scene (\d+)/);
      if (!Number.isNaN(rm)) {
        const sc = p.scenes[rm - 1];
        if (!sc) return `There's no scene ${rm}.`;
        s.deleteScene(id, sc.id);
        return `Removed scene ${rm}: ${sc.title}.`;
      }
      const zm = n(/zoom scene (\d+)/);
      if (!Number.isNaN(zm)) {
        const sc = p.scenes[zm - 1];
        if (!sc) return `There's no scene ${zm}.`;
        s.updateFx(id, sc.id, { zoom: "strong" });
        s.selectScene(id, sc.id);
        return `Scene ${zm} now uses a strong zoom.`;
      }
      if (/closing scene|outro/.test(t)) {
        s.addScene(id, p.scenes.length, sceneFromScreen("reports", "Closing scene"));
        return `Added a closing scene on the reports screen as scene ${p.scenes.length + 1}.`;
      }
      if (/no cursor/.test(t)) {
        p.scenes.forEach((sc) => s.updateFx(id, sc.id, { cursor: false }));
        return "Turned the cursor off in every scene.";
      }
      if (/fade transitions?/.test(t)) {
        p.scenes.forEach((sc) => s.updateFx(id, sc.id, { transition: "fade" }));
        return "Every scene now fades into the next.";
      }
      if (/quieter music/.test(t) || /louder music/.test(t)) {
        const v = Math.max(0, Math.min(100, p.settings.musicVolume + (/quieter/.test(t) ? -20 : 20)));
        s.updateSettings(id, { musicVolume: v });
        return `Music volume is now ${v}.`;
      }
      if (/no captions/.test(t)) {
        s.updateSettings(id, { captions: false });
        return "Captions are off.";
      }
      if (/bigger captions/.test(t)) {
        const v = Math.min(48, p.settings.captionSize + 6);
        s.updateSettings(id, { captionSize: v });
        return `Captions are now ${v}px.`;
      }
      return "Got it, I've updated your storyboard.";
    },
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

/** The scene a code change affects (mock): the first board scene, else scene 2. */
export function updateSceneIndex(scenes: Pick<Scene, "screen">[]) {
  const board = scenes.findIndex((s) => s.screen === "board");
  return board >= 0 ? board : Math.min(1, Math.max(0, scenes.length - 1));
}

const TEASER_S = 15;

/** Shortens (or stretches) every scene in proportion so they add up to `seconds`, in whole seconds. */
export function fitToSeconds(scenes: Scene[], seconds: number): Scene[] {
  const total = totalDuration(scenes);
  const exact = scenes.map((s) => (s.duration / total) * seconds);
  const whole = exact.map((d) => Math.max(1, Math.floor(d)));
  // Largest remainders get the leftover seconds.
  let left = seconds - whole.reduce((a, b) => a + b, 0);
  const order = exact.map((d, i) => [d - Math.floor(d), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) whole[order[k][1]]++;
  return scenes.map((s, i) => ({ ...s, duration: whole[i] }));
}

/** "taskly-launch-video-v2.mp4" */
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

export const fileCountFor = (p: Pick<ProjectRecord, "code">) => p.code.fileCount || 214;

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
