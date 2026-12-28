"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Headphones, Users, WifiOff } from "lucide-react";
import { useNavigationStore } from "@/stores/navigation-store";
import { useRoomStore } from "@/stores/room-store";
import { useOffline } from "@/hooks/useOffline";

export function StatusBar() {
  const { currentScreen, pop, jump } = useNavigationStore();
  const { room, connected } = useRoomStore();
  const { isOffline } = useOffline();
  const [time, setTime] = useState("");
  useEffect(() => {
    const update = () =>
      setTime(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }),
      );
    update();
    const timer = setInterval(update, 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <header className="lcd-header">
      {currentScreen.id !== "home" && (
        <button aria-label="Back" onClick={pop}>
          <ChevronLeft />
        </button>
      )}
      <h1 className="flex-1 truncate">
        {currentScreen.id === "spotify-import"
          ? "Spotify import"
          : currentScreen.title}
      </h1>
      {isOffline && <WifiOff size={17} aria-label="Offline" />}
      {room ? (
        <button
          className="flex items-center gap-1"
          onClick={() => jump({ id: "party-room", title: "Listen Together" })}
        >
          <Users size={17} />
          {room.code}
          {!connected && "…"}
        </button>
      ) : (
        <Headphones size={18} />
      )}
      <time>{time}</time>
    </header>
  );
}
