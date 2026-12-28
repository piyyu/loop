import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getProvider } from "@/providers/provider-registry";
import type { Song } from "@/types/music";

/**
 * GET /api/music/search
 * Search for songs. Searches both database and music provider.
 * ?q=query — search by query
 * ?type=all — return all songs
 * ?type=albums — return grouped albums
 * ?type=artists — return grouped artists
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim().replace(/\s+/g, " ");
    const type = searchParams.get("type");

    // Return all songs from database
    if (type === "all") {
      const songs = await prisma.song.findMany({
        include: { match: true },
        orderBy: { title: "asc" },
        take: 500,
      });

      return NextResponse.json({
        songs: songs.map((s) => ({
          id: s.id,
          spotifyId: s.spotifyId,
          title: s.title,
          artist: s.artist,
          album: s.album,
          albumArt: s.albumArt,
          duration: s.duration,
          trackNumber: s.trackNumber,
          streamUrl: s.match?.streamUrl || null,
        })),
      });
    }

    // Return grouped albums
    if (type === "albums") {
      const songs = await prisma.song.findMany({
        orderBy: { album: "asc" },
      });

      const albumMap = new Map<
        string,
        {
          name: string;
          artist: string;
          imageUrl: string | null;
          songCount: number;
        }
      >();

      for (const song of songs) {
        const albumName = song.album || "Unknown Album";
        if (!albumMap.has(albumName)) {
          albumMap.set(albumName, {
            name: albumName,
            artist: song.artist,
            imageUrl: song.albumArt,
            songCount: 0,
          });
        }
        albumMap.get(albumName)!.songCount++;
      }

      return NextResponse.json({
        albums: Array.from(albumMap.values()),
      });
    }

    // Return grouped artists
    if (type === "artists") {
      const songs = await prisma.song.findMany({
        orderBy: { artist: "asc" },
      });

      const artistMap = new Map<
        string,
        { name: string; imageUrl: string | null; songCount: number }
      >();

      for (const song of songs) {
        if (!artistMap.has(song.artist)) {
          artistMap.set(song.artist, {
            name: song.artist,
            imageUrl: song.albumArt,
            songCount: 0,
          });
        }
        artistMap.get(song.artist)!.songCount++;
      }

      return NextResponse.json({
        artists: Array.from(artistMap.values()),
      });
    }

    if (!query) return NextResponse.json({ songs: [] });

    const [library, catalog] = await Promise.allSettled([
      searchLibrary(query),
      searchCatalog(query, request.signal),
    ]);
    const songs = library.status === "fulfilled" ? library.value : [];
    if (catalog.status === "rejected") {
      // A provider outage must not look like a successful search with no matches.
      if (!songs.length) {
        return NextResponse.json(
          { error: "Song search is unavailable. Please try again." },
          { status: 503 },
        );
      }
      return NextResponse.json({ songs, libraryOnly: true });
    }

    for (const result of catalog.value) {
      const existing = songs.find(
        (song) =>
          song.id === result.id ||
          (song.title.toLowerCase() === result.title.toLowerCase() &&
            song.artist.toLowerCase() === result.artist.toLowerCase() &&
            (!song.duration ||
              !result.duration ||
              Math.abs(song.duration - result.duration) <= 3000)),
      );
      if (existing) {
        // Keep the library identity while using a fresh URL from the catalog.
        if (result.streamUrl) existing.streamUrl = result.streamUrl;
        existing.albumArt ??= result.albumArt;
      } else {
        songs.push(result);
      }
    }
    return NextResponse.json({ songs });
  } catch (error) {
    console.error("Search API error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}

async function searchCatalog(
  query: string,
  signal: AbortSignal,
): Promise<Song[]> {
  const results = await getProvider().searchSong(query, undefined, signal);
  return results.map(
    ({ id, title, artist, album, albumArt, duration, streamUrl }) => ({
      id,
      title,
      artist,
      album,
      albumArt,
      duration,
      spotifyId: "",
      trackNumber: null,
      streamUrl: streamUrl || undefined,
    }),
  );
}

async function searchLibrary(query: string): Promise<Song[]> {
  if (!process.env.DATABASE_URL) return [];

  // Don't make the online catalog wait for a full database connection timeout.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const rows = await Promise.race([
      prisma.song.findMany({
        where: {
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { artist: { contains: query, mode: "insensitive" } },
            { album: { contains: query, mode: "insensitive" } },
          ],
        },
        include: { match: true },
        take: 20,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Library timed out")), 1800);
      }),
    ]);
    return rows.map(({ match, ...song }) => ({
      ...song,
      streamUrl: match?.streamUrl || undefined,
    }));
  } finally {
    clearTimeout(timer);
  }
}
