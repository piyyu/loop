"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Link2, LoaderCircle, RefreshCw, X } from "lucide-react";
import { useNavigationStore } from "@/stores/navigation-store";
import { playlistId, type ImportedPlaylist } from "@/lib/spotify-playlist";
import { savePlaylist } from "@/lib/playlist-library";
import { authorize, callbackUrl, syncPlaylists } from "@/lib/spotify-sync";

export function SpotifyImportScreen() {
  const { currentScreen, pop, push } = useNavigationStore();
  const [account, setAccount] = useState(!!currentScreen.data?.account);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<{
    message: string;
    playlist?: ImportedPlaylist;
  } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const cache = useQueryClient();
  const config = useQuery({
    queryKey: ["spotify-config"],
    enabled: account,
    retry: false,
    queryFn: async () => {
      const response = await fetch("/api/spotify/sync");
      if (!response.ok) throw new Error();
      return (await response.json()).clientId as string | null;
    },
  });
  useEffect(() => () => abort.current?.abort(), []);
  function reset(mode: boolean) {
    setAccount(mode);
    setDone(null);
    setError("");
  }
  function cancel() {
    abort.current?.abort();
    pop();
  }
  async function run() {
    if (abort.current) return;
    setError("");
    if (!account && !playlistId(url)) {
      setError("Use a Spotify playlist link or spotify:playlist: URI.");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    const signal = controller.signal;
    try {
      if (account) {
        if (!config.data) return;
        setBusy("Waiting for Spotify…");
        const token = await authorize(config.data, signal);
        setBusy("Reading playlists…");
        const result = await syncPlaylists(
          token,
          signal,
          savePlaylist,
          setBusy,
        );
        setDone({
          message: [
            `${result.imported} playlists saved`,
            result.skipped &&
              `${result.skipped} inaccessible playlists skipped`,
            result.unavailable &&
              `${result.unavailable} unavailable items skipped`,
          ]
            .filter(Boolean)
            .join(" · "),
        });
      } else {
        setBusy("Reading playlist…");
        const response = await fetch("/api/spotify/import-public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
          signal,
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Import failed. Check your link.");
        const playlist: ImportedPlaylist = data.playlist;
        signal.throwIfAborted();
        await savePlaylist(playlist);
        setUrl("");
        setDone({
          playlist,
          message:
            `${playlist.songCount} songs saved on this device` +
            (playlist.skipped
              ? ` · ${playlist.skipped} unavailable items skipped`
              : ""),
        });
      }
    } catch (err) {
      if (!signal.aborted)
        setError(
          err instanceof DOMException
            ? "Check browser storage permissions and your connection, then try again."
            : err instanceof Error
              ? err.message
              : "Import failed. Try again.",
        );
    } finally {
      void cache.invalidateQueries({ queryKey: ["playlist-imports"] });
      abort.current = null;
      setBusy("");
    }
  }
  const redirect = callbackUrl(location.origin);
  const playlist = done?.playlist;
  return (
    <div className="spotify-panel">
      {done ? (
        <div className="spotify-result">
          <Check size={28} />
          <h2>{playlist?.name || "Sync complete"}</h2>
          <p role="status">{done.message}</p>
          <div className="spotify-actions">
            <button onClick={() => reset(account)}>Import more</button>
            <button
              className="primary-key"
              onClick={() => {
                if (playlist) {
                  useNavigationStore
                    .getState()
                    .jump({ id: "playlists", title: "Playlists" });
                  push({
                    id: "playlist-detail",
                    title: playlist.name,
                    data: { playlistId: playlist.id },
                  });
                } else
                  useNavigationStore
                    .getState()
                    .jump({ id: "playlists", title: "Playlists" });
              }}
            >
              {playlist ? "Open playlist" : "View playlists"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="import-modes" aria-label="Spotify import method">
            <button
              disabled={!!busy}
              aria-pressed={!account}
              onClick={() => reset(false)}
            >
              <Link2 size={16} />
              Playlist link
            </button>
            <button
              disabled={!!busy}
              aria-pressed={account}
              onClick={() => reset(true)}
            >
              <RefreshCw size={15} />
              Account sync
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                cancel();
              }
            }}
          >
            {account ? (
              <>
                <p>
                  Save readable playlists, including private ones, in this
                  browser. Sync again to update them.
                </p>
                {config.isSuccess && !config.data && (
                  <p className="setup-note">
                    Set <code>SPOTIFY_CLIENT_ID</code> and register{" "}
                    <code>{redirect.href}</code> in Spotify’s dashboard. Restart
                    Loop.
                  </p>
                )}
                {config.isError && (
                  <p role="alert">
                    Couldn’t check Spotify settings.{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => void config.refetch()}
                    >
                      Retry
                    </button>
                  </p>
                )}
              </>
            ) : (
              <>
                <p>
                  Open a public playlist in Spotify and choose Share → Copy
                  link.
                </p>
                <label className="playlist-input">
                  <Link2 size={18} />
                  <input
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label="Spotify playlist link"
                    placeholder="https://open.spotify.com/playlist/…"
                    value={url}
                    disabled={!!busy}
                    onChange={(e) => {
                      setUrl(e.target.value);
                      setError("");
                    }}
                  />
                  {url && !busy && (
                    <button
                      aria-label="Clear link"
                      type="button"
                      onClick={() => {
                        setUrl("");
                        setError("");
                      }}
                    >
                      <X size={17} />
                    </button>
                  )}
                </label>
                {!error && !busy && (
                  <p className="fine-print">
                    Only tracks in Spotify’s public preview are saved in this
                    browser.
                  </p>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {busy && (
              <p role="status" className="truncate">
                {busy}
              </p>
            )}
            <div className="spotify-actions">
              <button type="button" onClick={cancel}>
                Cancel
              </button>
              {account && config.isSuccess && !config.data ? (
                <button
                  className="primary-key"
                  type="button"
                  onClick={() => reset(false)}
                >
                  Use playlist link
                </button>
              ) : (
                <button
                  className="primary-key"
                  disabled={!!busy || (account ? !config.data : !url.trim())}
                  type="submit"
                >
                  {busy ? (
                    <LoaderCircle size={18} className="animate-spin" />
                  ) : account ? (
                    "Connect Spotify"
                  ) : (
                    "Import playlist"
                  )}
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </div>
  );
}
