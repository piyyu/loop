"use client";

import { useState } from "react";
import { useNavigationStore } from "@/stores/navigation-store";
import { useRoomStore } from "@/stores/room-store";
import {
  getMemberIdentity,
  getRememberedRoom,
  setMemberName,
} from "@/lib/room-client";
import { MenuList } from "@/components/ipod/MenuList";
import { unlockAudio } from "@/lib/audio-registry";
import type { MenuItem } from "@/types/navigation";

export function PartyScreen() {
  const { jump } = useNavigationStore();
  const { room, joining, error, createRoom, joinRoom } = useRoomStore();
  const [name, setName] = useState(() => getMemberIdentity().name);
  const remembered = getRememberedRoom();

  async function enter(code?: string) {
    if (joining) return;
    unlockAudio();
    if (name.trim() && name.trim() !== getMemberIdentity().name)
      setMemberName(name.trim());
    if (await (code ? joinRoom(code) : createRoom())) {
      jump({ id: "party-room", title: "Listen Together" });
    }
  }
  const items: MenuItem[] = room
    ? [
        {
          id: "current",
          label: "Return to " + room.code,
          action: () => jump({ id: "party-room", title: "Listen Together" }),
        },
      ]
    : [
        {
          id: "create",
          label: joining ? "Connecting…" : "Create a Room",
          subtitle: "Share a four-character code with friends",
          hasArrow: true,
          action: () => void enter(),
        },
        {
          id: "join",
          label: "Join with Code",
          hasArrow: true,
          action: () => {
            if (joining) return;
            if (name.trim() && name.trim() !== getMemberIdentity().name)
              setMemberName(name.trim());
            useRoomStore.setState({ error: null });
            useNavigationStore
              .getState()
              .push({ id: "party-join", title: "Join a Room" });
          },
        },
      ];
  if (!room && remembered)
    items.push({
      id: "rejoin",
      label: "Rejoin " + remembered,
      action: () => void enter(remembered),
      hasArrow: true,
    });
  return (
    <div className="flex h-full flex-col">
      <label className="flex items-center gap-3 px-5 py-3 text-sm font-bold">
        Your name
        <input
          type="text"
          className="min-w-0 flex-1 rounded-md border border-current/40 px-3 py-2 text-base font-normal"
          autoComplete="off"
          maxLength={24}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {error && (
        <p className="px-5 text-sm" role="alert">
          {error}
        </p>
      )}
      <MenuList items={items} />
    </div>
  );
}
