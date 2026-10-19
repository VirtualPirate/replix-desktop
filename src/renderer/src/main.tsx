import { createRoot } from "react-dom/client";
// Bundled fonts (the app works offline): mono fallback and the caption fonts.
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource/dm-serif-display/400.css";
import "@fontsource-variable/nunito/wght.css";
import "@fontsource-variable/oswald/wght.css";
import "./app/globals.css";
import Tracker from "@openreplay/tracker";
import { api } from "@/lib/api";
import { startDbSync } from "@/lib/db-sync";
import { startJobsBridge } from "@/lib/jobs";
import { hasAgent, useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { startUpdates } from "@/lib/updates";
import RootLayout from "./app/layout";

startDbSync(api, useStore)
  .then(() => {
    // Setup is skipped once an agent is saved, so look again at every launch: an agent installed since, or one this
    // version of Replix didn't look for yet, shows up. A miss keeps the saved one (only Check again forgets it).
    if (hasAgent(useStore.getState()))
      void api.cli.detect().then((f) => {
        const s = useStore.getState();
        s.connectCli({ claude: f.claude ?? s.cli, codex: f.codex ?? s.codex });
      }, () => {});
    // Jobs apply their results to the store, so they start once projects are loaded.
    return startJobsBridge();
  })
  .catch((e) => {
  console.error(e);
  useToast.getState().show("Couldn’t open your projects. Restart Replix to try again.");
});

startUpdates();

// Session replay (OpenReplay) of built runs, not dev or e2e. Inputs are obscured (its default).
if (import.meta.env.PROD && !api.e2e)
  void new Tracker({
    projectKey: "WWYJntv88wpbrzaQJiJ3",
    __DISABLE_SECURE_MODE: true, // the page is file://, not https
    inlineCss: 1, // its backend can't fetch our file:// stylesheets, so they are recorded from the page
  }).start();

createRoot(document.getElementById("root")!).render(<RootLayout />);
