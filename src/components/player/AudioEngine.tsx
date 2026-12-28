"use client";

import { useEffect } from "react";
import { useAudioPlayer } from "@/hooks/useAudioPlayer";
import { useKeyboard } from "@/hooks/useKeyboard";
import { useRoomSync } from "@/hooks/useRoomSync";
import { useSettingsStore } from "@/stores/settings-store";
import { usePlayerStore } from "@/stores/player-store";

/**
 * AudioEngine — hidden component that manages the HTML5 Audio element
 * and bridges it with the player store. Also handles keyboard shortcuts
 * and the listen-together sync engine.
 */
export function AudioEngine() {
  const { blocked, resume, failed, retry } = useAudioPlayer();
  useKeyboard();
  useRoomSync();

  const { sleepTimer } = useSettingsStore();
  const { pause, isPlaying } = usePlayerStore();

  // Sleep timer
  useEffect(() => {
    if (!sleepTimer || !isPlaying) return;

    const timeout = setTimeout(
      () => {
        pause();
        useSettingsStore.getState().setSleepTimer(null);
      },
      sleepTimer * 60 * 1000,
    );

    return () => clearTimeout(timeout);
  }, [sleepTimer, isPlaying, pause]);

  // Register service worker
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Service worker registration failed — non-critical
      });
    }
  }, []);

  return blocked || failed ? (
    <button
      type="button"
      onClick={failed ? retry : resume}
      className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900 px-5 py-3 text-sm font-semibold text-white shadow-lg"
    >
      {failed ? "Retry audio on this device" : "Enable audio on this device"}
    </button>
  ) : null;
}
