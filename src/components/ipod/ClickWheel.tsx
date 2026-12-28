"use client";

import { useRef } from "react";
import { useNavigationStore } from "@/stores/navigation-store";
import { usePlayerStore } from "@/stores/player-store";
import { useClickWheel } from "@/hooks/useClickWheel";
import { useHaptic } from "@/hooks/useHaptic";
import { useSounds } from "@/hooks/useSounds";

export function ClickWheel() {
  const { scrollUp, scrollDown, select, pop, goHome, currentScreen, jump } =
    useNavigationStore();
  const { togglePlay, next, previous, currentSong } = usePlayerStore();
  const haptic = useHaptic();
  const sounds = useSounds();
  const drag = useRef(false);
  const held = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function tick(action: () => void) {
    drag.current = true;
    clearTimeout(timer.current);
    action();
    sounds.click();
  }
  const { wheelProps } = useClickWheel({
    onScrollUp: () => tick(scrollUp),
    onScrollDown: () => tick(scrollDown),
  });
  function press(action: () => void) {
    haptic.select();
    sounds.select();
    action();
  }
  function play() {
    if (currentSong) togglePlay();
    else jump({ id: "search", title: "Search" });
  }
  return (
    <div
      className="wheel"
      onWheel={(e) => {
        if (e.deltaY > 0) scrollDown();
        else if (e.deltaY < 0) scrollUp();
      }}
    >
      <div
        className="rim"
        {...wheelProps()}
        onPointerDownCapture={() => {
          drag.current = false;
          held.current = false;
        }}
        onClickCapture={(e) => {
          if (e.detail && (drag.current || held.current)) e.stopPropagation();
        }}
      >
        <button
          className="wheel-menu"
          aria-label="Menu — back, hold for home"
          onPointerDown={() => {
            timer.current = setTimeout(() => {
              held.current = true;
              press(goHome);
            }, 500);
          }}
          onPointerUp={() => clearTimeout(timer.current)}
          onPointerCancel={() => clearTimeout(timer.current)}
          onClick={() => press(pop)}
        >
          MENU
        </button>
        {[-1, 1].map((sign) => (
          <button
            key={sign}
            aria-label={sign === 1 ? "Next track" : "Previous track"}
            className={sign === 1 ? "wheel-next" : "wheel-prev"}
            onClick={() => press(sign === 1 ? next : previous)}
          >
            <svg width="26" height="20" viewBox="0 0 26 20" fill="currentColor">
              <path d="M1 2v16l10-8V18l11-8L11 2v8zM22 2h3v16h-3z" />
            </svg>
          </button>
        ))}
        <button
          className="wheel-play"
          aria-label={currentSong ? "Play or pause" : "Find a song"}
          onClick={() => press(play)}
        >
          <svg width="28" height="20" viewBox="0 0 28 20" fill="currentColor">
            <path d="M2 2v16l12-8zM16 2h4v16h-4zM23 2h4v16h-4z" />
          </svg>
        </button>
      </div>
      <button
        className="wheel-center"
        aria-label="Select"
        onClick={() =>
          press(currentScreen.id === "now-playing" ? play : select)
        }
      >
        <span />
      </button>
    </div>
  );
}
