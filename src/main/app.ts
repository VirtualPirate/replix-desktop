// OWNER: backend core agent. App lifecycle, main window, wiring of db/ipc/files/share/watch.
import { app, BrowserWindow } from "electron";
import { join } from "node:path";

export function startApp() {
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      width: 1440,
      height: 900,
      webPreferences: { preload: join(__dirname, "../preload/index.js"), sandbox: false, contextIsolation: true },
    });
    if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
    else void win.loadFile(join(__dirname, "../renderer/index.html"));
  });
  app.on("window-all-closed", () => app.quit());
}
