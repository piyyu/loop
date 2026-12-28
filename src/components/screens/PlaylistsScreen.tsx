"use client";

import { useQuery } from "@tanstack/react-query";
import { MenuList } from "@/components/ipod/MenuList";
import { listImports } from "@/lib/playlist-library";
import type { MenuItem } from "@/types/navigation";
import type { Playlist } from "@/types/music";

export function PlaylistsScreen() {
  const local = useQuery({
    queryKey: ["playlist-imports"],
    queryFn: listImports,
    staleTime: 0,
    retry: false,
  });
  const remote = useQuery({
    queryKey: ["playlist-legacy"],
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/spotify/playlists", { signal });
      if (!response.ok) throw new Error("Cloud library unavailable");
      return (await response.json()).playlists as Playlist[];
    },
  });
  const imported = local.data ?? [];
  const ids = new Set(imported.map((p) => p.spotifyId));
  const playlists = [
    ...imported,
    ...(remote.data ?? []).filter((p) => !ids.has(p.spotifyId)),
  ];
  const items: MenuItem[] = [
    {
      id: "import-playlist",
      label: "Import playlist from Spotify",
      subtitle: "Paste a public link",
      screen: "spotify-import",
      hasArrow: true,
    },
    {
      id: "sync",
      label: "Sync with Spotify",
      subtitle: "Import your account’s playlists",
      screen: "spotify-import",
      data: { account: true },
      hasArrow: true,
    },
    ...playlists.map((p) => ({
      id: p.id,
      label: p.name,
      albumArt: p.imageUrl,
      icon: "♬",
      subtitle: `${p.songCount ?? 0} ${p.songCount === 1 ? "song" : "songs"}`,
      screen: "playlist-detail" as const,
      data: { playlistId: p.id },
      hasArrow: true,
    })),
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MenuList items={items} />
      <div className="playlist-summary" role="status">
        <span>
          {local.isError
            ? "Browser storage unavailable"
            : local.isPending
              ? "Loading…"
              : `${playlists.length} ${playlists.length === 1 ? "playlist" : "playlists"}`}
        </span>
        {remote.isError && <span>On this device only</span>}
      </div>
    </div>
  );
}
