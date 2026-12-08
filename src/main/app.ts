// App lifecycle, the main window, and wiring of db/ipc/files.
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from "electron";
import { Events } from "@shared/ipc";
import { join, resolve } from "node:path";
import { killGroups } from "./children";
import { cancelAll } from "./claude";
import { closeDb, openDb } from "./db";
import { handleRxFile, registerRxFileScheme } from "./files";
import { registerIpc } from "./ipc";
import { gcMusic } from "./music";
import { dbFile } from "./paths";
import { gcStyles, stopStaleRuns } from "./styles";

const BG = "#0f0f10"; // --rx-bg (src/styles/tokens.css)
// The style browser's reference videos: YouTube refuses an embed with no Referer (error 153), and a page loaded from
// file:// sends none. The app id (package.json build.appId) as a URL.
const EMBED_REFERER = "https://app.replix.desktop/";
let mainWindow: BrowserWindow | null = null;

/** Opens http(s)/mailto links in the default browser; anything else is refused. */
async function openExternal(url: string): Promise<void> {
  const { protocol } = new URL(url);
  if (!["http:", "https:", "mailto:"].includes(protocol)) throw new Error("Only web links can be opened");
  await shell.openExternal(url);
}

function createWindow(): BrowserWindow {
  const mac = process.platform === "darwin";
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 480,
    minHeight: 480,
    title: "Replix",
    backgroundColor: BG,
    show: false,
    ...(mac ? { titleBarStyle: "hiddenInset" as const } : { autoHideMenuBar: true }),
    webPreferences: { preload: join(__dirname, "../preload/index.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.once("ready-to-show", () => win.show());

  // Links leave the app for the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url).catch(() => {});
    return { action: "deny" };
  });
  // In-app routes are hash changes (no navigation). The only allowed navigation is the dev
  // server itself: file:, data: and rx-file: URLs all share origin "null", so never compare those.
  win.webContents.on("will-navigate", (e, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL;
    if (dev && /^https?:/.test(url) && URL.parse(url)?.origin === URL.parse(dev)?.origin) return;
    e.preventDefault();
    openExternal(url).catch(() => {});
  });

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(__dirname, "../renderer/index.html"));
  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });
  return (mainWindow = win);
}

export function startApp() {
  app.setName("Replix");
  app.setPath("userData", process.env.REPLIX_USER_DATA ? resolve(process.env.REPLIX_USER_DATA) : join(app.getPath("appData"), "Replix"));
  registerRxFileScheme();
  // Devtron: an IPC inspector tab in DevTools. Unpackaged builds only (it is a devDependency).
  if (!app.isPackaged) import("@electron/devtron").then(({ devtron }) => devtron.install()).catch((e) => console.error("Devtron:", e));

  if (process.env.REPLIX_E2E !== "1") {
    if (!app.requestSingleInstanceLock()) {
      app.quit();
      return;
    }
    app.on("second-instance", () => {
      if (!mainWindow) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    });
  }

  app.whenReady().then(() => {
    try {
      openDb(dbFile());
    } catch (e) {
      dialog.showErrorBox("Replix can't open its data", `${dbFile()}\n\n${(e as Error)?.message ?? e}`);
      app.quit();
      return;
    }
    try {
      gcMusic(); // removed tracks no demo picks any more
    } catch (e) {
      console.error("[music]", e);
    }
    try {
      stopStaleRuns(); // no style job survives a quit
      gcStyles(); // removed styles no demo uses any more
    } catch (e) {
      console.error("[styles]", e);
    }
    handleRxFile();
    registerIpc();
    session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["https://www.youtube-nocookie.com/*"] }, (d, cb) => cb({ requestHeaders: { ...d.requestHeaders, Referer: EMBED_REFERER } }));
    // Outside dev, no Reload/DevTools accelerators: a reload mid-job would drop that job's result.
    // The app's own command menu (⌘K) covers everything else; macOS keeps Edit for copy/paste.
    if (!process.env.ELECTRON_RENDERER_URL)
      Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }]) : null);
    createWindow();
    app.on("activate", () => {
      if (!mainWindow) createWindow();
    });
  });

  // Quitting: the store's last changes (a run card's latest steps, an option just set) reach the DB first.
  let flushed = false;
  app.on("before-quit", (e) => {
    const win = mainWindow;
    if (flushed || !win || win.isDestroyed()) return;
    flushed = true;
    e.preventDefault();
    const quit = () => app.quit();
    ipcMain.once(Events.flushed, quit);
    setTimeout(quit, 2000);
    win.webContents.send(Events.flush);
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("will-quit", () => {
    for (const stop of [cancelAll, killGroups, closeDb]) {
      try {
        stop();
      } catch (e) {
        console.error("[quit]", e);
      }
    }
  });
}
