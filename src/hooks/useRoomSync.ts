"use client";

import { useEffect } from "react";
import { useRoomStore } from "@/stores/room-store";
import { usePlayerStore } from "@/stores/player-store";
import { getAudioElement } from "@/lib/audio-registry";
import type { QueuedSong } from "@/types/room";
import type { Song } from "@/types/music";

function queuedToSong(q: QueuedSong): Song {
  return {
    id: q.id,
    spotifyId: "",
    title: q.title,
    artist: q.artist,
    album: q.album ?? null,
    albumArt: q.albumArt ?? null,
    duration: q.duration,
    trackNumber: null,
    streamUrl: q.streamUrl,
  };
}

// Read the media clock directly. Browser timeupdate events can lag by hundreds of ms.
export function alignRoomAudio(audio: HTMLAudioElement, force = false) {
  const room = useRoomStore.getState();
  const state = room.state;
  const player = usePlayerStore.getState();
  if (
    !state?.current ||
    state.current.id !== player.currentSong?.id ||
    !audio.readyState ||
    audio.seeking ||
    audio.error
  )
    return;

  const target = room.expectedPositionMs() / 1000;
  const drift = target - audio.currentTime;
  if (Math.abs(drift) > (force || !state.isPlaying ? 0.08 : 0.45)) {
    audio.currentTime = Number.isFinite(audio.duration)
      ? Math.min(target, audio.duration)
      : target;
  }
}

// Only user controls write to the server. Applying a snapshot must never broadcast
// another action, even when a follower joins paused or receives a new queue.
export function followRoom() {
  const { state, expectedPositionMs } = useRoomStore.getState();
  const player = usePlayerStore.getState();
  if (!state?.current) {
    player.clearQueue();
    return;
  }
  const changed =
    player.currentSong?.id !== state.current.id ||
    player.currentSong.streamUrl !== state.current.streamUrl ||
    Boolean(player.error);
  const currentSong = changed
    ? queuedToSong(state.current)
    : player.currentSong!;
  const queue = [currentSong, ...state.queue.map(queuedToSong)];
  usePlayerStore.setState({
    currentSong,
    queue,
    originalQueue: queue,
    queueIndex: 0,
    isPlaying: state.isPlaying,
    playbackSpeed: 1,
    shuffle: false,
    repeat: "off",
    seekTo: null,
    ...(changed && {
      progress: expectedPositionMs() / 1000,
      duration: 0,
      isLoading: true,
      error: null,
    }),
  });
  const audio = getAudioElement();
  if (audio && !changed) alignRoomAudio(audio, true);
}

export function useRoomSync() {
  useEffect(() => {
    if (useRoomStore.getState().room) followRoom();
    const unsubscribe = useRoomStore.subscribe((room, previous) => {
      if (
        room.room?.code !== previous.room?.code ||
        room.state?.rev !== previous.state?.rev
      ) {
        followRoom();
      }
    });
    const correctDrift = () => {
      const audio = getAudioElement();
      if (audio && !audio.ended) alignRoomAudio(audio);
    };
    const timer = setInterval(correctDrift, 750);
    document.addEventListener("visibilitychange", correctDrift);
    return () => {
      clearInterval(timer);
      unsubscribe();
      document.removeEventListener("visibilitychange", correctDrift);
    };
  }, []);
}
