"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Song } from "@/types/music";

interface SearchResponse {
  songs: Song[];
  libraryOnly?: boolean;
}

export function useMusicSearch(input: string) {
  const query = input.trim().replace(/\s+/g, " ");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 280);
    return () => clearTimeout(timer);
  }, [query]);

  // Change keys immediately so the previous request is canceled during debounce.
  return useQuery({
    queryKey: ["music-search", query],
    enabled: Boolean(query) && query === debounced,
    retry: false,
    queryFn: async ({ signal }): Promise<SearchResponse> => {
      const response = await fetch(
        `/api/music/search?q=${encodeURIComponent(query)}`,
        { signal },
      );
      if (!response.ok) throw new Error("Song search unavailable");
      const data = await response.json();
      if (!Array.isArray(data?.songs))
        throw new Error("Invalid search response");
      return data;
    },
  });
}
