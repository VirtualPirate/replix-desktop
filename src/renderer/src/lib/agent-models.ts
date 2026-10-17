import { api } from "./api";
import { useStore } from "./store";

let revision = 0;
export async function loadCodexModels(refresh = false) {
  const current = ++revision;
  useStore.setState({ modelStatus: "loading", modelError: "", codexModels: [] });
  try {
    const models = await api.cli.models(refresh);
    if (current !== revision || !useStore.getState().codex) return;
    const first = models.find((m) => m.isDefault) ?? models[0];
    useStore.setState((s) => {
      const remembered = s.agent === "codex" ? models.find((m) => m.id === s.model) : undefined;
      const chosen = remembered ?? first;
      const effort = chosen?.efforts.some((e) => e.id === s.effort) ? s.effort! : chosen?.defaultEffort;
      return { codexModels: models, modelStatus: "ready", demos: s.demos.map((d) => d.agent === "codex" && !d.model && chosen ? { ...d, model: chosen.id, effort: effort! } : d) };
    });
  } catch (e) {
    if (current !== revision) return;
    const message = String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
    useStore.setState({ modelStatus: "error", modelError: message });
  }
}
export function startModelCatalog() {
  let previous = useStore.getState().codex;
  const update = () => {
    const state = useStore.getState();
    if (!state.hydrated || state.codex === previous) return;
    previous = state.codex;
    if (previous) void loadCodexModels(true);
    else { revision++; useStore.setState({ codexModels: [], modelStatus: "idle", modelError: "" }); }
  };
  useStore.subscribe(update);
  update();
}
