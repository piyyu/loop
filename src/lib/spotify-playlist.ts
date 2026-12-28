import type { Playlist, Song } from "@/types/music";

export type ImportedPlaylist = Playlist & {
  songs: Song[];
  skipped: number;
  importedAt: number;
  source: "link" | "account";
};

const idPattern = /^[a-zA-Z0-9]{22}$/;
export function playlistId(input: string) {
  const value = input.trim();
  const uri = /^spotify:playlist:([a-zA-Z0-9]{22})$/.exec(value);
  if (uri) return uri[1];
  try {
    const url = new URL(value);
    if (
      url.origin !== "https://open.spotify.com" ||
      url.username ||
      url.password
    )
      return null;
    return (
      /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?playlist\/([a-zA-Z0-9]{22})\/?$/i.exec(
        url.pathname,
      )?.[1] ?? null
    );
  } catch {
    return null;
  }
}

type Image = { url?: string };
export type SpotifyList = {
  id: string;
  name: string;
  images?: Image[];
  description?: string;
  items?: { total: number };
  tracks?: { total: number };
};
type Track = {
  id?: string;
  uri?: string;
  type?: string;
  is_local?: boolean;
  title?: string;
  name?: string;
  subtitle?: string;
  artists?: { name: string }[];
  album?: { name: string; images?: Image[] };
  duration?: number;
  duration_ms?: number;
};
export type SpotifyEntry = {
  item?: Track | null;
  track?: Track | null;
  is_local?: boolean;
};
function artwork(images?: Image[]) {
  return (
    images?.find(
      (img) =>
        typeof img?.url === "string" &&
        /^https:\/\/(?:[\w-]+\.)*(?:scdn\.co|spotifycdn\.com)\//i.test(img.url),
    )?.url ?? null
  );
}

export function toPlaylist(
  list: SpotifyList,
  entries: (Track | null)[],
  source: ImportedPlaylist["source"],
): ImportedPlaylist {
  if (!idPattern.test(list.id) || typeof list.name !== "string")
    throw new Error("Invalid playlist metadata");
  const songs: Song[] = [];
  const imageUrl = artwork(list.images);
  for (const entry of entries) {
    if (!entry || entry.is_local || (entry.type && entry.type !== "track"))
      continue;
    const id = entry.uri
      ? /^spotify:track:([A-Za-z0-9]{22})$/.exec(entry.uri)?.[1]
      : entry.id;
    const title = entry.title || entry.name;
    if (
      !id ||
      !idPattern.test(id) ||
      typeof title !== "string" ||
      !title.trim()
    )
      continue;
    const artist =
      entry.artists
        ?.map((a) => a.name)
        .filter(Boolean)
        .join(", ") || entry.subtitle;
    const duration = Number(entry.duration_ms ?? entry.duration);
    songs.push({
      id,
      spotifyId: id,
      title,
      artist: artist || "Unknown artist",
      album: entry.album?.name ?? null,
      albumArt: artwork(entry.album?.images) ?? imageUrl,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
      trackNumber: songs.length + 1,
    });
  }
  return {
    id: "spotify:" + list.id,
    spotifyId: list.id,
    name: list.name || "Untitled playlist",
    description: list.description ?? null,
    imageUrl,
    songs,
    songCount: songs.length,
    skipped: entries.length - songs.length,
    source,
    importedAt: Date.now(),
  };
}

export function parseEmbed(html: string, id: string) {
  const json = html.match(
    /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
  )?.[1];
  const entity =
    json && JSON.parse(json)?.props?.pageProps?.state?.data?.entity;
  if (!entity || !Array.isArray(entity.trackList))
    throw new Error("Missing playlist");
  return toPlaylist(
    { id, name: entity.name || entity.title, images: entity.coverArt?.sources },
    entity.trackList,
    "link",
  );
}
