import { createRoot } from "react-dom/client";
// Bundled fonts (the app works offline): mono fallback and the caption fonts.
import "@fontsource-variable/inter/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource/dm-serif-display/400.css";
import "@fontsource-variable/nunito/wght.css";
import "@fontsource-variable/oswald/wght.css";
import "./app/globals.css";
import { api } from "@/lib/api";
import { startDbSync } from "@/lib/db-sync";
import { startJobsBridge } from "@/lib/jobs";
import { useStore } from "@/lib/store";
import { useToast } from "@/lib/toast";
import { startModelCatalog } from "@/lib/agent-models";
import { startUpdates } from "@/lib/updates";
import RootLayout from "./app/layout";

startDbSync(api, useStore)
  // Jobs apply their results to the store, so they start once projects are loaded.
  .then(startJobsBridge)
  .catch((e) => {
  console.error(e);
  useToast.getState().show("Couldn’t open your projects. Restart Replix to try again.");
});

startUpdates();
startModelCatalog();

createRoot(document.getElementById("root")!).render(<RootLayout />);
