"use client";

import { useSettingsStore } from "@/stores/settings-store";

let context: AudioContext | undefined;

// Short damped feedback triggered only by a user gesture.
export function useSounds() {
  const enabled = useSettingsStore((s) => s.clickSounds);
  function tick(frequency: number) {
    if (!enabled || !window.AudioContext) return;
    context ??= new AudioContext();
    const osc = context.createOscillator();
    const gain = context.createGain();
    const now = context.currentTime;
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.024);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
    osc.connect(gain).connect(context.destination);
    osc.start();
    osc.stop(now + 0.025);
  }
  return { click: () => tick(1250), select: () => tick(790) };
}
