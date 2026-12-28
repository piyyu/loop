"use client";

/**
 * Global registry of the app's HTMLAudioElement so subsystems
 * (like the listen-together sync engine) can fine-tune playback
 * without prop drilling through React.
 */

let instance: HTMLAudioElement | null = null;

export function registerAudioElement(audio: HTMLAudioElement): void {
  instance = audio;
}

export function unregisterAudioElement(audio: HTMLAudioElement): void {
  if (instance === audio) instance = null;
}

export function getAudioElement(): HTMLAudioElement | null {
  return instance;
}

// Use a short silent WAV on the same element during the join gesture. Calling
// play() with no source leaves the request pending on mobile browsers.
export function unlockAudio(): void {
  const audio = instance;
  if (!audio || audio.src) return;
  const silence =
    "data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgICA";
  audio.src = silence;
  void audio
    .play()
    .catch(() => {
      // The player presents a local retry control if real playback is blocked.
    })
    .finally(() => {
      if (audio.src === silence) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
    });
}
