// App lifecycle, the main window, and wiring of db/ipc/files/share/watch.
import { app, BrowserWindow, dialog, Menu } from "electron";
import { join, resolve } from "node:path";
import { cancelAll } from "./claude";
import { closeDb, openDb } from "./db";
import { handleRxFile, registerRxFileScheme } from "./files";
import { openExternal, registerIpc } from "./ipc";
import { dbFile } from "./paths";
import { closeShare } from "./share";
import { stopAllWatchers } from "./watch";

const BG = "#0f0f10"; // --rx-bg (src/styles/tokens.css)
let mainWindow: BrowserWindow | null = null;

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
    handleRxFile();
    registerIpc();
    // Outside dev, no Reload/DevTools accelerators: a reload mid-job would drop that job's result.
    // The app's own command menu (⌘K) covers everything else; macOS keeps Edit for copy/paste.
    if (!process.env.ELECTRON_RENDERER_URL)
      Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }]) : null);
    createWindow();
    app.on("activate", () => {
      if (!mainWindow) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("will-quit", () => {
    for (const stop of [cancelAll, stopAllWatchers, closeShare, closeDb]) {
      try {
        stop();
      } catch (e) {
        console.error("[quit]", e);
      }
    }
  });
}
