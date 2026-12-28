"use client";

import { useState, useEffect, useRef } from "react";
import { useRoomStore } from "@/stores/room-store";
import { usePlayerStore } from "@/stores/player-store";
import { useSettingsStore } from "@/stores/settings-store";
import { formatSeconds } from "@/utils/format";
import { getAudioFile, saveAudioFile, deleteAudioFile } from "@/utils/storage";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Shuffle,
  Repeat,
  Heart,
  Download,
  Loader2,
} from "lucide-react";
import Image from "next/image";

/**
 * Now Playing screen — shows album art, song info, progress, and controls.
 * This is the iPod's main playback display.
 */
export function NowPlayingScreen() {
  const {
    currentSong,
    isPlaying,
    progress,
    duration,
    shuffle,
    repeat,
    isLoading,
    error,
    requestSeek,
    togglePlay,
    toggleShuffle,
    cycleRepeat,
    next,
    previous,
  } = usePlayerStore();
  const { room, error: roomError } = useRoomStore();
  const { darkMode } = useSettingsStore();

  const dragging = useRef(false);
  const [preview, setPreview] = useState<number | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const textColor = "var(--ink)";
  const mutedColor = "var(--ink)";

  const progressFill = darkMode ? "#7AA05A" : "#4A7A2A";

  // Check favorited & downloaded states when currentSong changes
  useEffect(() => {
    if (!currentSong) return;

    // Check IndexedDB
    getAudioFile(currentSong.id).then((file) => {
      setIsDownloaded(!!file);
    });

    // Check Database Favorites
    fetch("/api/favorites")
      .then((res) => res.json())
      .then((data) => {
        const favs = data.songs || [];
        setIsFavorite(
          favs.some((s: { id: string }) => s.id === currentSong.id),
        );
      })
      .catch(() => {});
  }, [currentSong]);

  const toggleFavoriteState = async () => {
    if (!currentSong) return;

    try {
      const res = await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          songId: currentSong.id,
          song: currentSong,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setIsFavorite(data.favorited);
      }
    } catch (err) {
      console.error("Failed to toggle favorite:", err);
    }
  };

  const toggleDownloadState = async () => {
    if (!currentSong) return;

    if (isDownloaded) {
      try {
        await deleteAudioFile(currentSong.id);
        await fetch(`/api/downloads?songId=${currentSong.id}`, {
          method: "DELETE",
        });
        setIsDownloaded(false);
      } catch (err) {
        console.error("Failed to delete download:", err);
      }
    } else {
      setIsDownloading(true);
      try {
        let downloadUrl = currentSong.streamUrl;
        if (!downloadUrl) {
          const resStream = await fetch(
            `/api/music/stream?id=${encodeURIComponent(currentSong.id)}&provider=jiosaavn`,
          );
          if (resStream.ok) {
            const dataStream = await resStream.json();
            downloadUrl = dataStream.streamUrl;
          }
        }

        if (!downloadUrl) throw new Error("No stream URL found");

        const response = await fetch(downloadUrl);
        if (!response.ok) throw new Error("Network error downloading file");

        const buffer = await response.arrayBuffer();
        await saveAudioFile(currentSong.id, buffer, "audio/mp4");

        await fetch("/api/downloads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            songId: currentSong.id,
            fileKey: `audio-${currentSong.id}`,
            fileSize: buffer.byteLength,
            song: {
              ...currentSong,
              streamUrl: downloadUrl,
            },
          }),
        });

        setIsDownloaded(true);
      } catch (err) {
        console.error("Failed to download song:", err);
      } finally {
        setIsDownloading(false);
      }
    }
  };

  if (!currentSong) {
    return (
      <div className="flex items-center justify-center h-full">
        <div
          style={{
            fontFamily: "Chicago, system-ui",
            fontSize: "12px",
            color: mutedColor,
          }}
        >
          {roomError ||
            (room ? "Waiting for shared playback…" : "No song playing")}
        </div>
      </div>
    );
  }

  return (
    <div className="now-playing h-full flex flex-col px-4 py-3 justify-between select-none overflow-y-auto">
      {/* Song details + album art section */}
      <div className="flex gap-4 items-center flex-1 min-h-0">
        {/* Album art with subtle rotate on play */}
        <div
          className="relative flex-shrink-0 rounded-lg overflow-hidden shadow-md"
          style={{
            width: "min(32%, 165px, max(80px, 100cqh - 140px))",
            aspectRatio: "1",
            background: darkMode ? "#1A2A1A" : "#8A9A7A",
          }}
        >
          {currentSong.albumArt ? (
            <Image
              src={currentSong.albumArt}
              alt={`${currentSong.album || currentSong.title} album art`}
              width={105}
              height={105}
              className="w-full h-full object-cover"
              unoptimized
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-4xl opacity-30">
              ♫
            </div>
          )}
        </div>

        {/* Text information */}
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <h2
            className="font-bold truncate leading-tight hover:underline cursor-pointer"
            onClick={togglePlay}
            style={{
              color: textColor,
              fontSize: "clamp(16px, 2vw, 22px)",
              fontFamily: "Chicago, system-ui",
            }}
          >
            {currentSong.title}
          </h2>
          <div
            className="truncate mt-1 text-xs"
            style={{
              color: mutedColor,
              fontFamily: "Chicago, system-ui",
            }}
          >
            {currentSong.artist}
          </div>
          <div
            className="truncate mt-0.5 text-xs"
            style={{
              color: mutedColor,
              fontFamily: "Chicago, system-ui",
              opacity: 0.8,
            }}
          >
            {currentSong.album}
          </div>

          {/* Favorites & Downloads buttons */}
          <div className="flex gap-3 mt-2 flex-wrap">
            <button
              onClick={toggleFavoriteState}
              className="flex items-center gap-1 text-xs cursor-pointer hover:opacity-80 transition-opacity active:scale-95"
              style={{
                color: isFavorite ? "#D94A4A" : mutedColor,
                fontFamily: "Chicago, system-ui",
              }}
              title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
            >
              <Heart size={15} fill={isFavorite ? "currentColor" : "none"} />
              <span>{isFavorite ? "Liked" : "Like"}</span>
            </button>
            <button
              onClick={toggleDownloadState}
              disabled={isDownloading}
              className="flex items-center gap-1 text-xs cursor-pointer hover:opacity-80 transition-opacity active:scale-95 disabled:opacity-50"
              style={{
                color: isDownloaded ? progressFill : mutedColor,
                fontFamily: "Chicago, system-ui",
              }}
              title={isDownloaded ? "Delete offline file" : "Download song"}
            >
              {isDownloading ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Download size={15} />
              )}
              <span>
                {isDownloading
                  ? "Downloading..."
                  : isDownloaded
                    ? "Offline"
                    : "Download"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Error message */}
      {isLoading && <span className="text-xs">Loading audio…</span>}
      {(error || roomError) && (
        <div
          className="text-center py-1 text-xs font-bold"
          style={{
            color: "#D94A4A",
            fontFamily: "Chicago, system-ui",
          }}
        >
          {error || roomError}
        </div>
      )}

      {/* Progress controls */}
      <div className="w-full mt-2">
        <input
          className="w-full cursor-pointer accent-[var(--ink)]"
          type="range"
          min={0}
          max={duration || 1}
          value={preview ?? Math.min(progress, duration)}
          step={0.1}
          disabled={!duration}
          aria-label="Playback position"
          onPointerDown={() => {
            dragging.current = true;
          }}
          onChange={(e) => {
            const value = Number(e.target.value);
            if (dragging.current) setPreview(value);
            else requestSeek(value);
          }}
          onPointerCancel={() => {
            dragging.current = false;
            setPreview(null);
          }}
          onPointerUp={(e) => {
            if (dragging.current) requestSeek(Number(e.currentTarget.value));
            dragging.current = false;
            setPreview(null);
          }}
        />
        {/* Time values */}
        <div
          className="flex justify-between mt-1 text-xs"
          style={{ color: mutedColor }}
        >
          <span style={{ fontFamily: "Chicago, system-ui" }}>
            {formatSeconds(preview ?? progress)}
          </span>
          <span style={{ fontFamily: "Chicago, system-ui" }}>
            -{formatSeconds(Math.max(0, duration - (preview ?? progress)))}
          </span>
        </div>
      </div>

      {/* Dedicated hardware buttons row */}
      <div className="flex items-center justify-evenly mt-1 px-2">
        {!room && (
          <button
            onClick={toggleShuffle}
            className="p-2 rounded-lg cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-90"
            style={{ color: shuffle ? progressFill : mutedColor }}
            aria-label="Shuffle"
          >
            <Shuffle size={16} />
          </button>
        )}

        {/* Previous */}
        <button
          onClick={previous}
          className="p-2 rounded-lg cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-90"
          style={{ color: textColor }}
          aria-label="Previous"
        >
          <SkipBack size={18} fill="currentColor" />
        </button>

        {/* Play / Pause - Large */}
        <button
          onClick={togglePlay}
          className="p-3 rounded-full cursor-pointer transition-all active:scale-95 shadow"
          style={{
            background: darkMode ? "#C8D8B8" : "#1a1a1a",
            color: darkMode ? "#0F1410" : "#B8C9A3",
          }}
          aria-label={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" className="ml-0.5" />
          )}
        </button>

        {/* Next */}
        <button
          onClick={next}
          className="p-2 rounded-lg cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-90"
          style={{ color: textColor }}
          aria-label="Next"
        >
          <SkipForward size={18} fill="currentColor" />
        </button>

        {!room && (
          <button
            onClick={cycleRepeat}
            className="p-2 rounded-lg cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5 active:scale-90"
            style={{ color: repeat !== "off" ? progressFill : mutedColor }}
            aria-label="Repeat"
          >
            <Repeat size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
