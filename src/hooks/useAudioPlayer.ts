"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePlayerStore } from "@/stores/player-store";
import { useRoomStore } from "@/stores/room-store";
import { alignRoomAudio } from "@/hooks/useRoomSync";
import {
  registerAudioElement,
  unregisterAudioElement,
} from "@/lib/audio-registry";
import { getAudioFile, createBlobUrl } from "@/utils/storage";
import type { Song } from "@/types/music";

async function resolveSource(song: Song, signal: AbortSignal) {
  const downloaded = await getAudioFile(song.id).catch(() => null);
  signal.throwIfAborted();
  if (downloaded) return createBlobUrl(downloaded.data, downloaded.mimeType);
  if (song.streamUrl) return song.streamUrl;

  const query = encodeURIComponent(`${song.title} ${song.artist}`);
  const search = await fetch(`/api/music/search?q=${query}`, { signal });
  if (search.ok) {
    const { songs = [] }: { songs: Song[] } = await search.json();
    const match =
      songs.find((s) => s.streamUrl && s.id === song.id) ??
      songs.find(
        (s) =>
          s.streamUrl &&
          s.title.toLowerCase() === song.title.toLowerCase() &&
          s.artist.toLowerCase() === song.artist.toLowerCase(),
      );
    if (match?.streamUrl) return match.streamUrl;
  }
  const stream = await fetch(
    `/api/music/stream?id=${encodeURIComponent(song.id)}`,
    { signal },
  );
  return stream.ok
    ? ((await stream.json()).streamUrl as string | undefined)
    : undefined;
}

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const error = usePlayerStore((s) => s.error);
  const currentSong = usePlayerStore((s) => s.currentSong);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const volume = usePlayerStore((s) => s.volume);
  const isMuted = usePlayerStore((s) => s.isMuted);
  const playbackSpeed = usePlayerStore((s) => s.playbackSpeed);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const resume = useCallback(() => {
    const audio = audioRef.current;
    if (!audio?.src || !usePlayerStore.getState().isPlaying) return;
    alignRoomAudio(audio, true);
    const source = audio.src;
    audio.play().catch((error: DOMException) => {
      if (
        audio.src !== source ||
        !usePlayerStore.getState().isPlaying ||
        error.name === "AbortError"
      )
        return;
      if (error.name === "NotAllowedError") setBlocked(true);
      else usePlayerStore.getState().setError("Unable to play this track");
    });
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audioRef.current = audio;
    registerAudioElement(audio);
    audio.preload = "auto";
    audio.onplaying = () => {
      setBlocked(false);
      const { currentSong, recent } = usePlayerStore.getState();
      if (currentSong && recent[0]?.id !== currentSong.id) {
        usePlayerStore.setState({
          recent: [
            currentSong,
            ...recent.filter((s) => s.id !== currentSong.id),
          ].slice(0, 50),
        });
      }
    };
    return () => {
      unregisterAudioElement(audio);
      audio.onplaying = null;
      audioRef.current = null;
    };
  }, []);

  // Keep each load independent of play/pause. A late result must never replace
  // a newer source or resume a track that the room has since paused.
  useEffect(() => {
    const audio = audioRef.current;
    if (!currentSong || !audio) return;
    const controller = new AbortController();
    const { signal } = controller;
    let blobUrl: string | undefined;
    const active = () =>
      !signal.aborted && usePlayerStore.getState().currentSong === currentSong;
    const fail = () => {
      if (!active()) return;
      // A failure on one listener's device must not skip the track for everyone.
      usePlayerStore.setState({
        isLoading: false,
        error: "Unable to load this track",
      });
    };
    usePlayerStore.setState({ isLoading: true, duration: 0, error: null });
    resolveSource(currentSong, signal)
      .then((source) => {
        if (source?.startsWith("blob:")) blobUrl = source;
        if (!active()) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        if (!source) return fail();
        setBlocked(false);
        audio.ontimeupdate = () => {
          if (active())
            usePlayerStore.getState().setProgress(audio.currentTime);
        };
        audio.ondurationchange = () => {
          if (active() && Number.isFinite(audio.duration))
            usePlayerStore.getState().setDuration(audio.duration);
        };
        audio.onended = () => {
          if (!active() || !audio.ended || !usePlayerStore.getState().isPlaying)
            return;
          const room = useRoomStore.getState();
          if (room.room && room.state?.current?.id !== currentSong.id) return;
          usePlayerStore.getState().next();
        };
        audio.onerror = fail;
        audio.onloadedmetadata = () => {
          const { seekTo } = usePlayerStore.getState();
          if (seekTo !== null) {
            audio.currentTime = seekTo;
            usePlayerStore.setState({ seekTo: null });
          }
          alignRoomAudio(audio, true);
        };
        audio.oncanplay = () => {
          if (active()) usePlayerStore.getState().setLoading(false);
        };
        audio.src = source;
        audio.load();
        audio.playbackRate = usePlayerStore.getState().playbackSpeed;
        if (usePlayerStore.getState().isPlaying) resume();
      })
      .catch(fail);

    return () => {
      controller.abort();
      audio.ontimeupdate =
        audio.ondurationchange =
        audio.onended =
        audio.onerror =
        audio.onloadedmetadata =
        audio.oncanplay =
          null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [currentSong, resume, retryCount]);

  useEffect(() => {
    if (isPlaying) resume();
    else audioRef.current?.pause();
  }, [isPlaying, resume]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackSpeed;
  }, [playbackSpeed]);

  useEffect(() => {
    const audio = audioRef.current;
    if (seekTo !== null && audio?.readyState) {
      audio.currentTime = seekTo;
      usePlayerStore.setState({ seekTo: null, progress: seekTo });
    }
  }, [seekTo]);

  // MediaSession API for lock screen controls
  useEffect(() => {
    if (!("mediaSession" in navigator) || !currentSong) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentSong.title,
      artist: currentSong.artist,
      album: currentSong.album || "",
      artwork: currentSong.albumArt
        ? [{ src: currentSong.albumArt, sizes: "512x512", type: "image/jpeg" }]
        : [],
    });

    navigator.mediaSession.setActionHandler("play", () =>
      usePlayerStore.getState().play(),
    );
    navigator.mediaSession.setActionHandler("pause", () =>
      usePlayerStore.getState().pause(),
    );
    navigator.mediaSession.setActionHandler("previoustrack", () =>
      usePlayerStore.getState().previous(),
    );
    navigator.mediaSession.setActionHandler("nexttrack", () =>
      usePlayerStore.getState().next(),
    );
  }, [currentSong]);

  return {
    blocked: blocked && isPlaying,
    resume,
    failed: Boolean(error && currentSong && isPlaying),
    retry: () => setRetryCount((count) => count + 1),
  };
}
