import { openDB, type DBSchema } from "idb";
import type { ImportedPlaylist } from "./spotify-playlist";

interface Library extends DBSchema {
  playlists: { key: string; value: ImportedPlaylist };
}
function library() {
  return openDB<Library>("loop-playlists", 1, {
    upgrade(db) {
      db.createObjectStore("playlists", { keyPath: "id" });
    },
  });
}
export async function savePlaylist(playlist: ImportedPlaylist) {
  const db = await library();
  try {
    await db.put("playlists", playlist);
  } finally {
    db.close();
  }
}
export async function loadPlaylist(id: string) {
  const db = await library();
  try {
    return await db.get("playlists", id);
  } finally {
    db.close();
  }
}
export async function removePlaylist(id: string) {
  const db = await library();
  try {
    await db.delete("playlists", id);
  } finally {
    db.close();
  }
}
export async function listImports() {
  const db = await library();
  try {
    return (await db.getAll("playlists")).sort(
      (a, b) => b.importedAt - a.importedAt,
    );
  } finally {
    db.close();
  }
}
