"use client";

import { AudioLines, Disc3 } from "lucide-react";
import {
  useNavigationStore,
  SCREEN_DEFINITIONS,
} from "@/stores/navigation-store";
import { usePlayerStore } from "@/stores/player-store";
import { useRoomStore } from "@/stores/room-store";
import { MenuList } from "@/components/ipod/MenuList";
import { formatSeconds } from "@/utils/format";

function Preview() {
  const { currentSong, isPlaying, progress, duration } = usePlayerStore();
  const { push } = useNavigationStore();
  return (
    <button
      className="preview"
      onClick={() =>
        push(
          currentSong
            ? { id: "now-playing", title: "Now Playing" }
            : { id: "search", title: "Search" },
        )
      }
    >
      <span className="landscape" aria-hidden="true" />
      <span className="preview-info">
        <span className="micro">
          {isPlaying ? <AudioLines size={16} /> : <Disc3 size={16} />} Now
          Playing
        </span>
        <strong className="block truncate">
          {currentSong?.title || "No track selected"}
        </strong>
        {currentSong && (
          <span className="text-xs block truncate">{currentSong.artist}</span>
        )}
        <span className="timeline">
          <span>{formatSeconds(progress)}</span>
          <span className="track">
            <span
              style={{
                width: duration ? (progress / duration) * 100 + "%" : 0,
              }}
            />
          </span>
          {formatSeconds(duration)}
        </span>
      </span>
    </button>
  );
}
export function HomeMenu() {
  const room = useRoomStore((s) => s.room);
  const items = SCREEN_DEFINITIONS.home!.items!.map((item) =>
    room && item.id === "party"
      ? { ...item, label: "Room " + room.code, screen: "party-room" as const }
      : item,
  );
  return (
    <div className="home-view">
      <MenuList items={items} />
      <Preview />
    </div>
  );
}
