// Where things live on disk. Every module asks here instead of joining paths itself.
import { app } from "electron";
import { dirname, join } from "node:path";
import { isUserStyle } from "@shared/options";
import type { BuiltinStyle, Style } from "@shared/types";
import { getStyle } from "./db";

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
/** The user's styles: one folder each, the style job's cwd (reference, poster, ref/, pass<N>/). */
export const stylesDir = () => join(userData(), "styles");
export const styleDir = (id: string) => join(stylesDir(), id);
/** A style pass's folder: its job.json, the generated skill, style.json and the proof. */
export const passDir = (id: string, pass: number) => join(styleDir(id), `pass${pass}`);
/** Every user style's generated skill has this folder name (the slash command). */
export const CUSTOM_SKILL = "create-custom-demo-video";

/** resources/ in dev (repo) and in a packaged app (process.resourcesPath). */
export const resourcesDir = () => (app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "resources"));
/** One skill per style; the folder name is also its slash command. A user style's is its latest pass's. */
const SKILLS: Record<BuiltinStyle, string> = { walkthrough: "create-product-demo-video", polished: "create-polished-demo-video", launch: "create-launch-demo-video", spotlight: "create-spotlight-demo-video", neon: "create-neon-demo-video", airy: "create-airy-demo-video", aurora: "create-aurora-demo-video", halo: "create-halo-demo-video", kinetic: "create-kinetic-demo-video", sky: "create-sky-demo-video" };
export const skillDir = (style: Style) =>
  isUserStyle(style) ? join(passDir(style, getStyle(style)?.pass ?? 0), "skill", CUSTOM_SKILL) : join(resourcesDir(), "skill", SKILLS[style]);
/** The bundled writer skill that makes a user style. */
export const writerSkillDir = () => join(resourcesDir(), "skill", "write-video-style");
/** Every built-in style's skill (the writer's templates). */
export const builtinSkillDirs = () => Object.values(SKILLS).map((s) => join(resourcesDir(), "skill", s));
export const musicDir = () => join(resourcesDir(), "music");
/** The Kokoro TTS model, fetched by scripts/fetch-model.mjs on `npm install`. */
export const modelsDir = () => join(resourcesDir(), "models");
/** One short clip per voice, played by the Audio tab's preview (no TTS model needed). */
export const voiceSamplesDir = () => join(resourcesDir(), "voice-samples");
