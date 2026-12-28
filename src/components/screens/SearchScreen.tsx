"use client";

import { useState, useRef, type KeyboardEvent } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import { useNavigationStore } from "@/stores/navigation-store";
import { useRoomStore } from "@/stores/room-store";
import { useMusicSearch } from "@/hooks/useMusicSearch";
import { MenuList } from "@/components/ipod/MenuList";
import type { MenuItem } from "@/types/navigation";
import { songToQueued } from "@/types/room";
import { startPlayback } from "@/lib/playback";
import { formatTime } from "@/utils/format";

export function SearchScreen() {
  const { room, state, error, sendAction, identityRef } = useRoomStore();
  const [queueMode, setQueueMode] = useState(false);
  const adding = queueMode && room && state?.current;
  const query = useNavigationStore((s) => s.searchQuery);
  const input = useRef<HTMLInputElement>(null);
  const search = useMusicSearch(query);
  const results = search.data?.songs ?? [];

  function changeQuery(value: string) {
    useNavigationStore.setState({ searchQuery: value, selectedIndex: 0 });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    const nav = useNavigationStore.getState();
    switch (event.key) {
      case "ArrowDown":
        nav.scrollDown();
        break;
      case "ArrowUp":
        nav.scrollUp();
        break;
      case "Enter":
        if (results.length) nav.select();
        else if (search.isError) void search.refetch();
        break;
      case "Escape":
        if (query) changeQuery("");
        else nav.pop();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  const items: MenuItem[] = results.map((song, index) => ({
    id: song.id,
    label: song.title,
    icon: "♬",
    albumArt: song.albumArt,
    subtitle: [
      room && state?.current?.id === song.id
        ? "Now playing"
        : state?.queue.some((s) => s.id === song.id)
          ? "Queued"
          : null,
      song.artist,
      song.duration ? formatTime(song.duration) : null,
    ]
      .filter(Boolean)
      .join(" · "),
    action: () => {
      if (room) {
        const queued = songToQueued(song, identityRef.name);
        if (adding) {
          void sendAction({ type: "add-to-queue", song: queued });
          return;
        }
        // Playing a search result should preserve the room's upcoming tracks.
        void sendAction({ type: "play-now", song: queued });
      } else startPlayback(results, index);
      useNavigationStore
        .getState()
        .push({ id: "now-playing", title: "Now Playing" });
    },
  }));

  return (
    <div className="flex h-full flex-col">
      <div className="mx-3 my-2 flex shrink-0 items-center gap-2 rounded-lg border border-current/20 bg-current/5 px-2.5 shadow-inner focus-within:border-current/60">
        <Search size={16} aria-hidden />
        <input
          ref={input}
          type="text"
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Song, artist or album"
          className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-current/65"
          autoFocus
          autoComplete="off"
          aria-label="Search for songs"
        />
        {query && (
          <button
            className="grid size-8 place-items-center"
            aria-label="Clear search"
            onClick={() => {
              changeQuery("");
              input.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {room && state?.current && (
        <div className="flex gap-2 px-3 pb-1 text-xs font-bold">
          {["Play now", "Add to queue"].map((label, i) => (
            <button
              key={label}
              onClick={() => setQueueMode(i === 1)}
              className="rounded px-3 py-1.5 aria-pressed:bg-[var(--ink)] aria-pressed:text-[var(--paper)]"
              aria-pressed={queueMode === (i === 1)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {room && error && (
        <p className="px-4 text-sm" role="alert">
          {error}
        </p>
      )}
      {items.length ? (
        <>
          {search.data?.libraryOnly && (
            <div className="px-4 pb-2 text-xs" role="status">
              Catalog unavailable · Library matches only
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            <MenuList items={items} />
          </div>
        </>
      ) : (
        <div
          className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-sm"
          role="status"
        >
          {!query.trim() ? (
            <span className="opacity-75">
              Search your library and the catalog
            </span>
          ) : search.isPaused ? (
            "Offline. Search will resume when connected."
          ) : search.isPending ? (
            <>
              <LoaderCircle className="animate-spin" size={18} />
              Searching…
            </>
          ) : search.isError ? (
            <>
              Search unavailable
              <button
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]"
                onClick={() => void search.refetch()}
              >
                Try again
              </button>
            </>
          ) : (
            "No matching songs"
          )}
        </div>
      )}
    </div>
  );
}
