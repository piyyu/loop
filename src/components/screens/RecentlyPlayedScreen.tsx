"use client";

import { useEffect, useState } from "react";
import { usePlayerStore } from "@/stores/player-store";
import { useNavigationStore } from "@/stores/navigation-store";
import { MenuList } from "@/components/ipod/MenuList";
import type { MenuItem } from "@/types/navigation";
import type { Song } from "@/types/music";
import { startPlayback } from "@/lib/playback";
import { formatTime } from "@/utils/format";

/**
 * Recently Played screen — shows play history.
 */
export function RecentlyPlayedScreen() {
  const { push } = useNavigationStore();
  const recent = usePlayerStore((s) => s.recent);
  const [history, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchHistory() {
      try {
        const res = await fetch("/api/history");
        if (res.ok) {
          const data = await res.json();
          setSongs(data.songs || []);
        }
      } catch {
        // silent
      } finally {
        setLoading(false);
      }
    }
    fetchHistory();
  }, []);

  const songs = [
    ...recent,
    ...history.filter((s) => !recent.some((track) => track.id === s.id)),
  ];
  if (loading && !songs.length) {
    return (
      <div className="flex items-center justify-center h-full">
        <div
          style={{
            fontFamily: "Chicago, system-ui",
            fontSize: "12px",
            color: "#5A6A4A",
          }}
        >
          <div className="animate-spin text-2xl mb-2 text-center">⟳</div>
          <div className="text-center">Loading...</div>
        </div>
      </div>
    );
  }

  if (songs.length === 0) {
    return (
      <div className="flex items-center justify-center h-full px-6">
        <div
          className="text-center"
          style={{
            fontFamily: "Chicago, system-ui",
            fontSize: "12px",
            color: "#5A6A4A",
          }}
        >
          No listening history yet
        </div>
      </div>
    );
  }

  const items: MenuItem[] = songs.map((song, index) => ({
    id: `${song.id}-${index}`,
    label: song.title,
    albumArt: song.albumArt,
    icon: "♬",
    subtitle: `${song.artist} · ${formatTime(song.duration)}`,
    action: () => {
      startPlayback(songs, index);
      push({ id: "now-playing", title: "Now Playing" });
    },
  }));

  return <MenuList items={items} />;
}
