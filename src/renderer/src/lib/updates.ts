// The app update (src/main/updater.ts): main owns it and pushes every change; this mirrors it for the
// banner and the Check for Updates command. `dismissed` is the version the user said Later to.
import { create } from "zustand";
import type { UpdateSnapshot } from "@shared/ipc";
import { api } from "./api";
import { useToast } from "./toast";

export const useUpdates = create<UpdateSnapshot & { dismissed: string | null }>(() => ({
  state: { status: "idle" },
  version: "",
  enabled: false,
  canInstall: false,
  dismissed: null,
}));

export function startUpdates() {
  // The browser dev stub has no backend.
  if (!api.updates) return;
  void api.updates.state().then((s) => useUpdates.setState(s));
  api.updates.onChange((s) => useUpdates.setState(s));
}

/** Replix › Check for Updates…: says what it found; an update to act on shows the banner (again). */
export async function checkForUpdates() {
  const s = await api.updates.check();
  useUpdates.setState({ ...s, dismissed: null });
  const toast = useToast.getState().show;
  if (s.state.status === "error") toast("Couldn’t check for updates");
  else if (s.state.status === "idle") toast(`Replix ${s.version} is up to date`);
  else if (s.state.status === "available" && s.canInstall) toast(`Downloading Replix ${s.state.version}…`);
}
