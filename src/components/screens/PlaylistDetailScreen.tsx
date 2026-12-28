"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigationStore } from "@/stores/navigation-store";
import { MenuList } from "@/components/ipod/MenuList";
import type { MenuItem } from "@/types/navigation";
import type { Song } from "@/types/music";
import { startPlayback } from "@/lib/playback";
import { formatTime, shuffleArray } from "@/utils/format";
import { loadPlaylist, removePlaylist } from "@/lib/playlist-library";

export function PlaylistDetailScreen() {
  const { currentScreen, push, pop } = useNavigationStore();
  const id = String(currentScreen.data?.playlistId ?? "");
  const local = id.startsWith("spotify:");
  const cache = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);
  const result = useQuery({
    queryKey: ["playlist", id],
    retry: false,
    staleTime: 0,
    queryFn: async ({ signal }): Promise<Song[]> => {
      if (local) {
        const stored = await loadPlaylist(id);
        if (!stored) throw new Error();
        return stored.songs;
      }
      const response = await fetch(
        "/api/spotify/playlists?id=" + encodeURIComponent(id),
        { signal },
      );
      if (!response.ok) throw new Error();
      return (await response.json()).songs;
    },
  });
  if (result.isPending)
    return (
      <div role="status" className="m-auto text-sm">
        Loading playlist…
      </div>
    );
  if (result.isError)
    return (
      <button
        className="m-auto text-sm underline"
        onClick={() => void result.refetch()}
      >
        Playlist unavailable. Retry
      </button>
    );
  if (confirm)
    return (
      <div className="spotify-panel">
        <div className="spotify-result">
          <h2>Remove this playlist?</h2>
          <p>
            This removes the copy in this browser. Your Spotify playlist stays
            unchanged.
          </p>
          {error && <p role="alert">Couldn’t remove this playlist.</p>}
          <div className="spotify-actions">
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button
              className="primary-key"
              onClick={async () => {
                try {
                  await removePlaylist(id);
                  void cache.invalidateQueries({
                    queryKey: ["playlist-imports"],
                  });
                  pop();
                } catch {
                  setError(true);
                }
              }}
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    );
  const songs = result.data;
  function play(queue: Song[], index = 0) {
    startPlayback(queue, index);
    push({ id: "now-playing", title: "Now Playing" });
  }
  const items: MenuItem[] = songs.length
    ? [
        {
          id: "play-all",
          label: "Play all",
          icon: "▶",
          subtitle: `${songs.length} songs`,
          action: () => play(songs),
        },
        {
          id: "shuffle-all",
          label: "Shuffle all",
          icon: "⤮",
          action: () => play(shuffleArray(songs)),
        },
        ...songs.map((song, i) => ({
          id: song.id + "-" + i,
          label: song.title,
          albumArt: song.albumArt,
          subtitle: [
            song.artist,
            song.duration ? formatTime(song.duration) : null,
          ]
            .filter(Boolean)
            .join(" · "),
          action: () => play(songs, i),
        })),
      ]
    : [];
  if (local)
    items.push({
      id: "remove",
      label: "Remove from this device",
      action: () => setConfirm(true),
    });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!songs.length && <p className="p-4 text-sm">This playlist is empty.</p>}
      <MenuList items={items} />
      {local && (
        <a
          className="playlist-summary"
          target="_blank"
          rel="noopener noreferrer"
          href={
            "https://open.spotify.com/playlist/" +
            encodeURIComponent(id.slice(8))
          }
        >
          Open in Spotify ↗
        </a>
      )}
    </div>
  );
}
