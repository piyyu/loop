"use client";

import { useState } from "react";
import { useNavigationStore } from "@/stores/navigation-store";
import { useRoomStore } from "@/stores/room-store";
import { formatTime } from "@/utils/format";
import { MenuList } from "@/components/ipod/MenuList";
import type { MenuItem } from "@/types/navigation";
import { Copy, Check } from "lucide-react";

export function PartyRoomScreen() {
  const { goHome, push } = useNavigationStore();
  const {
    room,
    members,
    state,
    connected,
    error,
    sendAction,
    leaveRoom,
    identityRef,
  } = useRoomStore();
  const [notice, setNotice] = useState("");
  if (!room)
    return (
      <div className="m-auto text-center">
        <p role="alert">{error || "Room closed"}</p>
        <button className="underline" onClick={goHome}>
          Home
        </button>
      </div>
    );
  const { code } = room;
  const items: MenuItem[] = [];
  if (state?.current) {
    items.push(
      {
        id: "now",
        label: state.current.title,
        subtitle: state.current.artist,
        albumArt: state.current.albumArt,
        hasArrow: true,
        action: () => push({ id: "now-playing", title: "Now Playing" }),
      },
      {
        id: "playpause",
        label: state.isPlaying ? "Pause" : "Play",
        icon: state.isPlaying ? "❙❙" : "▶",
        action: () =>
          void sendAction({ type: state.isPlaying ? "pause" : "play" }),
      },
      {
        id: "skip",
        label: state.queue.length ? "Skip to Next" : "End Playback",
        action: () => void sendAction({ type: "skip" }),
      },
    );
  }
  items.push(
    {
      id: "search",
      label: "Search for Music",
      subtitle: state?.current
        ? "Choose a track to play for everyone"
        : "Start listening together",
      screen: "search",
      hasArrow: true,
    },
    {
      id: "leave",
      label: "Leave Room",
      action: () => {
        void leaveRoom();
        goHome();
      },
    },
  );
  state?.queue.forEach((song, i) =>
    items.push({
      id: `q-${song.id}-${i}`,
      label: song.title,
      icon: "♬",
      albumArt: song.albumArt,
      subtitle: `${song.artist} · ${formatTime(song.duration)} · ${song.addedBy || "Guest"}`,
      action: () => void sendAction({ type: "play-now", song }),
    }),
  );
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-current/30 px-5 py-3">
        <button
          className="flex items-center gap-2 font-mono text-2xl font-bold tracking-widest"
          aria-label={"Copy room code " + code}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setNotice("Copied");
            } catch {
              setNotice("Share code " + code);
            }
          }}
        >
          {code}
          {notice === "Copied" ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <div className="min-w-0 text-right text-sm">
          <b>
            {connected ? members.length + " listening" : "Reconnecting…"}
            {room.hostMemberId === identityRef.memberId ? " · Host" : ""}
          </b>
          <div className="truncate">
            {members.map((m) => m.name || "Guest").join(", ")}
          </div>
        </div>
      </div>
      {room.temporary && (
        <span className="px-5 pt-1 text-xs">
          Temporary room · resets when the development server restarts
        </span>
      )}
      {notice && (
        <span className="px-5 text-xs" role="status">
          {notice}
        </span>
      )}
      {error && (
        <span className="px-5 text-sm" role="alert">
          {error}
        </span>
      )}
      <MenuList items={items} />
    </div>
  );
}
