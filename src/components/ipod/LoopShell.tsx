"use client";

import {
  House,
  Search,
  Users,
  Settings2,
  Infinity as Mark,
  Volume1,
  Volume2,
  VolumeX,
  Moon,
  Sun,
} from "lucide-react";
import { useNavigationStore } from "@/stores/navigation-store";
import { useRoomStore } from "@/stores/room-store";
import { usePlayerStore } from "@/stores/player-store";
import { useSettingsStore } from "@/stores/settings-store";
import { THEMES } from "@/types/settings";
import { Screen } from "./Screen";
import { ClickWheel } from "./ClickWheel";
import { useSounds } from "@/hooks/useSounds";

function Shortcuts() {
  const { currentScreen, jump } = useNavigationStore();
  const room = useRoomStore((s) => s.room);
  const sounds = useSounds();
  const keys = [
    ["home", "Home", House],
    ["search", "Search", Search],
    [room ? "party-room" : "party", room ? "Room" : "Together", Users],
    ["settings", "Settings", Settings2],
  ] as const;
  return (
    <nav className="keys" aria-label="Player shortcuts">
      {keys.map(([id, label, Icon]) => {
        const active =
          currentScreen.id === id ||
          (id === "party" && currentScreen.id === "party-join");
        return (
          <button
            key={id}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              jump({
                id,
                title: id.startsWith("party") ? "Listen Together" : label,
              });
              sounds.select();
            }}
          >
            <Icon size={19} />
            {label}
          </button>
        );
      })}
    </nav>
  );
}

function Fader() {
  const { volume, isMuted, setVolume, toggleMute } = usePlayerStore();
  const value = isMuted ? 0 : volume;
  return (
    <div className="fader">
      <button aria-label={isMuted ? "Unmute" : "Mute"} onClick={toggleMute}>
        {value ? <Volume1 size={21} /> : <VolumeX size={21} />}
      </button>
      <input
        type="range"
        aria-label="Volume"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        onChange={(e) => setVolume(Number(e.target.value) / 100)}
      />
      <button
        aria-label="Increase volume"
        onClick={() => setVolume(value + 0.1)}
      >
        <Volume2 size={21} />
      </button>
    </div>
  );
}

export function LoopShell() {
  const { theme, darkMode, toggleDarkMode } = useSettingsStore();
  const dark = darkMode || theme === "black";
  const colors = THEMES[theme];
  return (
    <div className="studio">
      <section
        className={dark ? "device graphite" : "device"}
        aria-label="Loop music player"
        style={
          {
            "--metal": dark ? "#404143" : colors.body,
            "--ink": dark ? "#c8d8b8" : colors.screenText,
            "--paper": dark ? "#0f1410" : colors.screen,
          } as React.CSSProperties
        }
      >
        <header className="plate">
          <div className="brand">
            <Mark size={44} strokeWidth={3.4} />
            Loop
          </div>
          <div className="grille" />
          <div className="lights">
            <i />
            STEREO
            <span />
            <button
              aria-label="Dark mode"
              aria-pressed={darkMode}
              onClick={toggleDarkMode}
            >
              {darkMode ? <Moon size={16} /> : <Sun size={17} />}
            </button>
          </div>
        </header>
        <div className="bezel">
          <div className="lcd">
            <Screen />
          </div>
        </div>
        <Shortcuts />
        <ClickWheel />
        <Fader />
      </section>
    </div>
  );
}
