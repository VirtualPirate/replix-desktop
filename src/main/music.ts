// The user's own music (the Music page, the Audio tab): files copied into <userData>/music/<id>.<ext>, one row each
// in the DB's music table. Main writes those rows; the renderer only lists them.
import { randomUUID } from "node:crypto";
import { promises as fs, rmSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { UserTrack } from "@shared/types";
import * as db from "./db";
import { musicUserDir } from "./paths";
import { probeAudio } from "./render/audio";

const EXTS: UserTrack["ext"][] = ["mp3", "wav", "m4a", "ogg", "flac"];
const UNREADABLE = "Couldn't read this file. Use an MP3, WAV, M4A, OGG or FLAC file.";

/** Copies the file into Replix and measures its length and loudness once (the render levels it from that). */
export async function addMusic(fileName: string, data: ArrayBuffer): Promise<UserTrack> {
  const ext = extname(fileName).slice(1).toLowerCase() as UserTrack["ext"];
  if (!EXTS.includes(ext)) throw new Error(UNREADABLE);
  const id: UserTrack["id"] = `u-${randomUUID()}`;
  const file = join(musicUserDir(), `${id}.${ext}`);
  await fs.mkdir(musicUserDir(), { recursive: true });
  await fs.writeFile(file, Buffer.from(data));
  const probe = await probeAudio(file);
  if (!probe) {
    await fs.rm(file, { force: true });
    throw new Error(UNREADABLE);
  }
  const track: UserTrack = { id, name: basename(fileName, extname(fileName)), file, ext, ...probe, addedAt: Date.now(), removed: false };
  db.putMusic(track);
  return track;
}

export function renameMusic(id: string, name: string): UserTrack {
  const t = db.getMusic(id);
  const trimmed = name.trim();
  if (!t || trimmed.length < 1 || trimmed.length > 120) throw new Error("Invalid name");
  const renamed = { ...t, name: trimmed };
  db.putMusic(renamed);
  return renamed;
}

/** Leaves the library; the file stays while a demo picks it (gcMusic). */
export function removeMusic(id: string): void {
  const t = db.getMusic(id);
  if (t) db.putMusic({ ...t, removed: true });
  gcMusic();
}

/** Removed tracks no demo picks lose their row and their file. After a remove and once at launch.
 *  ponytail: a demo that switches away from a removed track frees its file only at the next launch. */
export function gcMusic(): void {
  for (const t of db.dropUnusedMusic()) rmSync(t.file, { force: true });
}
