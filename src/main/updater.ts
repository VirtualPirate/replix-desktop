// Updates from the GitHub releases feed (`build.publish` in package.json, read from app-update.yml).
// Windows and the AppImage download in the background and install on Restart, or on the next quit.
// macOS (ad-hoc signed: Squirrel.Mac refuses an update whose signature differs from the running app's)
// and an installed deb (apt owns it) only learn that a version is out and send the user to the releases page.
import { app, shell } from "electron";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { autoUpdater } from "electron-updater";
import type { UpdateSnapshot, UpdateState } from "@shared/ipc";

const RELEASES_URL = "https://github.com/VirtualPirate/replix-desktop-release/releases/latest";
const FIRST_CHECK_MS = 30_000; // off the launch path
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/** How a Linux build was installed ("deb", "rpm"), null for an AppImage. electron-builder writes the file; electron-updater picks its updater from the same one. */
function linuxPackage(): string | null {
  if (process.platform !== "linux") return null;
  try {
    return readFileSync(join(process.resourcesPath, "package-type"), "utf8").trim() || null;
  } catch {
    return null;
  }
}

let state: UpdateState = { status: "idle" };
let enabled = false;
let canInstall = false;
let send: (s: UpdateSnapshot) => void = () => {};

export const snapshot = (): UpdateSnapshot => ({ state, version: app.getVersion(), enabled, canInstall });

function set(next: UpdateState): void {
  // An installer on disk stays offered until the restart: a later "none" or an offline check must not take Restart away.
  if (state.status === "ready") return;
  state = next;
  send(snapshot());
}

/** Checks now and answers the state after the check (a download it starts keeps going). */
export async function check(): Promise<UpdateSnapshot> {
  if (enabled) {
    try {
      await autoUpdater.checkForUpdates();
    } catch (e) {
      set({ status: "error", message: e instanceof Error ? e.message : String(e) }); // offline is the common case
    }
  }
  return snapshot();
}

/** Restart into the downloaded update, or open the releases page where this install can't update itself. */
export async function install(): Promise<void> {
  if (!canInstall) return shell.openExternal(RELEASES_URL);
  if (state.status !== "ready") return;
  if (process.platform !== "linux") return autoUpdater.quitAndInstall(); // app.quit(): before-quit saves first
  // AppImage: electron-updater would start the new file right away, and that instance quits on the
  // single-instance lock this one still holds (and app.relaunch's helper runs from this AppImage's mount,
  // gone once it exits). Swap the file, then a shell outside the mount starts it after this process ends.
  // The shell first closes what it inherited: the old mount's keepalive pipe would keep that mount (and
  // the deleted file's disk space) until the new app quits. bash: the AppImage's AppRun needs it anyway.
  let next = process.env.APPIMAGE!;
  autoUpdater.once("appimage-filename-updated", (path: string) => (next = path));
  if (!(autoUpdater as unknown as { install(silent: boolean, runAfter: boolean): boolean }).install(false, false)) return;
  const wait =
    '{ for f in /proc/$$/fd/*; do n=${f##*/}; ((n > 2)) && eval "exec $n>&-"; done; } 2>/dev/null; while kill -0 "$0" 2>/dev/null; do sleep 0.2; done; exec "$@"';
  spawn("bash", ["-c", wait, String(process.pid), next, ...process.argv.slice(1)], { detached: true, stdio: "ignore" }).unref();
  app.quit();
}

/** Starts the checks (30 s after launch, then every 6 h); `onChange` gets every new state. */
export function startUpdates(onChange: (s: UpdateSnapshot) => void): void {
  send = onChange;
  const testFeed = process.env.REPLIX_UPDATE_URL;
  // Off in dev (nothing to update from), in an unpacked Linux build, and in e2e runs unless a test feed is given.
  enabled = autoUpdater.isUpdaterActive() && (process.env.REPLIX_E2E !== "1" || !!testFeed);
  if (!enabled) return;
  if (testFeed) autoUpdater.setFeedURL({ provider: "generic", url: testFeed });
  canInstall = process.platform !== "darwin" && !linuxPackage();
  autoUpdater.autoDownload = canInstall; // never download what this install won't use
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => set({ status: "available", version: info.version }));
  autoUpdater.on("update-not-available", () => set({ status: "idle" }));
  autoUpdater.on("update-downloaded", (info) => set({ status: "ready", version: info.version }));
  autoUpdater.on("error", (e) => set({ status: "error", message: e.message }));

  setTimeout(() => void check(), FIRST_CHECK_MS).unref();
  setInterval(() => void check(), CHECK_EVERY_MS).unref();
}
