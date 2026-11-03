// Where things live on disk. Every module asks here instead of joining paths itself.
import { app } from "electron";
import { dirname, join } from "node:path";
import type { Style } from "@shared/types";

/** <userData>, overridable with REPLIX_USER_DATA (set before app ready, see app.ts). */
export const userData = () => app.getPath("userData");
export const dbFile = () => join(userData(), "replix.db");
export const projectDir = (projectId: string) => join(userData(), "projects", projectId);
const demoDir = (projectId: string, demoId: string) => join(projectDir(projectId), "demos", demoId);
export const versionDir = (projectId: string, demoId: string, version: number) => join(demoDir(projectId, demoId), `v${version}`);
/** Reference pictures dropped on the demo's chat (files.addImage). */
export const imagesDir = (projectId: string, demoId: string) => join(demoDir(projectId, demoId), "images");
/** A version's 4K video (Export… › 4K), next to its index.html: a duplicate demo's versions share the original's. */
export const export4kFile = (html: string) => join(dirname(html), "4k", "video.mp4");
/** The user's own tracks: <id>.<ext> (music.add). */
export const musicUserDir = () => join(userData(), "music");

/** resources/ in dev (repo) and in a packaged app (process.resourcesPath). */
export const resourcesDir = () => (app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "resources"));
/** One skill per style; the folder name is also its slash command. */
const SKILLS: Record<Style, string> = { walkthrough: "create-product-demo-video", polished: "create-polished-demo-video", launch: "create-launch-demo-video", spotlight: "create-spotlight-demo-video", neon: "create-neon-demo-video", airy: "create-airy-demo-video", aurora: "create-aurora-demo-video", halo: "create-halo-demo-video", kinetic: "create-kinetic-demo-video", sky: "create-sky-demo-video" };
export const skillDir = (style: Style) => join(resourcesDir(), "skill", SKILLS[style]);
export const musicDir = () => join(resourcesDir(), "music");
/** The Kokoro TTS model, fetched by scripts/fetch-model.mjs on `npm install`. */
export const modelsDir = () => join(resourcesDir(), "models");
/** One short clip per voice, played by the Audio tab's preview (no TTS model needed). */
export const voiceSamplesDir = () => join(resourcesDir(), "voice-samples");
