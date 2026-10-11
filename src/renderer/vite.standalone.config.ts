// The renderer alone in a browser (no Electron; lib/api.ts falls back to a dev stub):
//   npx vite --config src/renderer/vite.standalone.config.ts
// Mirrors the renderer section of electron.vite.config.ts.
import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: __dirname,
  resolve: { alias: { "@": resolve(__dirname, "src"), "@shared": resolve(__dirname, "../shared") } },
  plugins: [react(), tailwindcss()],
});
