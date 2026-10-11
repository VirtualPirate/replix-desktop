// Where things live on disk. Every module asks here instead of joining paths itself.
import { app } from "electron";
import { join } from "node:path";

/** <userData>, overridable with REPLIX_USER_DATA (set before app ready, see app.ts). */
export const userData = () => app.getPath("userData");
export const dbFile = () => join(userData(), "replix.db");
export const projectDir = (projectId: string) => join(userData(), "projects", projectId);
export const analysisDir = (projectId: string) => join(projectDir(projectId), "analysis");
export const viewsDir = (projectId: string) => join(analysisDir(projectId), "views");
export const demoDir = (projectId: string, demoId: string) => join(projectDir(projectId), "demos", demoId);
export const assetsDir = (projectId: string, demoId: string) => join(demoDir(projectId, demoId), "assets");
export const versionDir = (projectId: string, demoId: string, version: number) => join(demoDir(projectId, demoId), `v${version}`);

/** resources/ in dev (repo) and in a packaged app (process.resourcesPath). */
export const resourcesDir = () => (app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "resources"));
export const skillDir = () => join(resourcesDir(), "skill", "replix-demo-video");
export const playerHtml = () => join(skillDir(), "player", "player.html");
export const musicDir = () => join(resourcesDir(), "music");
