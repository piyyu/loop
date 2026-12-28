import type { MusicProvider } from "./music-provider";
import type { ProviderSong } from "@/types/music";

const DEFAULT_API = "https://saavnapi-nine.vercel.app";

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue {
  return value && typeof value === "object" ? (value as RecordValue) : {};
}

function text(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replace(/&quot;|&amp;|&apos;|&#0?39;|&#x27;/gi, (entity) => {
      if (entity.toLowerCase() === "&amp;") return "&";
      return entity.toLowerCase() === "&quot;" ? '"' : "'";
    });
}

// Older deployments return a single URL, newer ones offer several quality levels.
function bestUrl(value: unknown): string {
  const options = Array.isArray(value)
    ? value.map(record)
    : [{ url: value, quality: "" }];
  const ranked = options.sort(
    (a, b) =>
      (parseInt(text(b.quality)) || 0) - (parseInt(text(a.quality)) || 0),
  );
  for (const item of ranked) {
    const url = text(item.url || item.link);
    if (/^https?:\/\//i.test(url)) return url;
  }
  return "";
}

function parseSong(raw: unknown): ProviderSong | null {
  const song = record(raw);
  const id = text(song.id);
  const title = text(song.song || song.title || song.name);
  if (!id || !title) return null;

  const primary = record(song.artists).primary;
  const names = Array.isArray(primary)
    ? primary.map((a) => text(record(a).name)).filter(Boolean)
    : [];
  const artist =
    text(song.primary_artists || song.primaryArtists) ||
    names.join(", ") ||
    Object.keys(record(song.artistMap)).join(", ");
  const duration = Number(song.duration);
  return {
    id,
    title,
    artist: artist || "Unknown Artist",
    album: text(record(song.album).name || song.album) || "Unknown Album",
    albumArt: bestUrl(song.image).replace("150x150", "500x500") || null,
    duration: Number.isFinite(duration) && duration > 0 ? duration * 1000 : 0,
    streamUrl: bestUrl(song.media_url) || bestUrl(song.downloadUrl),
    quality:
      String(song["320kbps"]) === "true" ||
      (Array.isArray(song.downloadUrl) &&
        song.downloadUrl.some((entry) => record(entry).quality === "320kbps"))
        ? "high"
        : "medium",
    provider: "jiosaavn",
  };
}

export class JioSaavnProvider implements MusicProvider {
  readonly name = "jiosaavn";
  readonly displayName = "JioSaavn";
  private songs = new Map<string, ProviderSong>();

  async searchSong(
    query: string,
    _artist?: string,
    signal?: AbortSignal,
  ): Promise<ProviderSong[]> {
    const base = (
      process.env.NEXT_PUBLIC_JIOSAAVN_API_URL || DEFAULT_API
    ).replace(/\/+$/, "");
    const legacy = "/result/";
    const modern = base.endsWith("/api")
      ? "/search/songs"
      : "/api/search/songs";
    const modernFirst =
      new URL(base).hostname === "saavn.sumit.co" || base.endsWith("/api");
    const paths = modernFirst ? [modern, legacy] : [legacy, modern];
    const timeout = AbortSignal.timeout(6500);
    const init = {
      cache: "no-store" as const,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    };
    for (const path of paths) {
      const response = await fetch(
        `${base}${path}?query=${encodeURIComponent(query)}`,
        init,
      );
      if (response.status === 404) continue;
      if (!response.ok)
        throw new Error(`Catalog returned HTTP ${response.status}`);
      const payload: unknown = await response.json();
      const rows = Array.isArray(payload)
        ? payload
        : record(record(payload).data).results;
      if (!Array.isArray(rows) || record(payload).success === false) {
        throw new Error("Invalid catalog response");
      }

      const results = rows.map(parseSong).filter((song) => song !== null);
      if (rows.length && !results.length)
        throw new Error("Invalid catalog entries");
      for (const song of results) {
        this.songs.set(song.id, song);
        if (this.songs.size > 500)
          this.songs.delete(this.songs.keys().next().value!);
      }
      return results;
    }
    throw new Error("Catalog search endpoint unavailable");
  }

  async getStreamUrl(id: string): Promise<string> {
    const cached = this.songs.get(id)?.streamUrl;
    if (cached) return cached;
    throw new Error(`No stream URL available for: ${id}`);
  }

  async download(id: string): Promise<ArrayBuffer> {
    const streamUrl = await this.getStreamUrl(id);
    const response = await fetch(streamUrl);

    if (!response.ok) {
      throw new Error(`Download failed: ${response.status}`);
    }

    return response.arrayBuffer();
  }

  async getSong(id: string): Promise<ProviderSong | null> {
    return this.songs.get(id) ?? null;
  }
}
