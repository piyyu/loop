import {
  toPlaylist,
  type SpotifyEntry,
  type SpotifyList,
  type ImportedPlaylist,
} from "./spotify-playlist";

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function callbackUrl(origin: string) {
  const url = new URL("/api/spotify/callback", origin);
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  return url;
}

export async function authorize(clientId: string, signal: AbortSignal) {
  const redirect = callbackUrl(location.origin);
  if (
    !window.isSecureContext ||
    (redirect.protocol !== "https:" &&
      !["127.0.0.1", "[::1]"].includes(redirect.hostname))
  )
    throw new Error(
      "Open Loop over HTTPS or on this computer’s loopback address.",
    );
  const popup = window.open(
    "about:blank",
    "_blank",
    "popup,width=490,height=740",
  );
  if (!popup)
    throw new Error("Allow pop-ups for Loop to sign in with Spotify.");
  try {
    const verifier = encode(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = encode(
      new Uint8Array(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(verifier),
        ),
      ),
    );
    const state =
      (location.hostname === "localhost" ? "local-" : "remote-") +
      crypto.randomUUID();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirect.href,
      response_type: "code",
      scope: "playlist-read-private playlist-read-collaborative",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
      show_dialog: "true",
    });
    signal.throwIfAborted();
    const code = await new Promise<string>((resolve, reject) => {
      const stop = () => {
        window.removeEventListener("message", receive);
        signal.removeEventListener("abort", cancel);
        clearInterval(check);
      };
      const cancel = () => {
        stop();
        reject(new Error("Spotify sign-in cancelled."));
      };
      const receive = (e: MessageEvent) => {
        if (
          e.origin !== redirect.origin ||
          e.source !== popup ||
          e.data?.state !== state
        )
          return;
        stop();
        if (e.data.error || !e.data.code)
          reject(new Error("Spotify access wasn’t granted."));
        else resolve(e.data.code);
      };
      const deadline = Date.now() + 300000;
      const check = setInterval(() => {
        if (popup.closed || Date.now() > deadline) cancel();
      }, 500);
      window.addEventListener("message", receive);
      signal.addEventListener("abort", cancel, { once: true });
      popup.location.href = "https://accounts.spotify.com/authorize?" + params;
    });
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: redirect.href,
        code_verifier: verifier,
      }),
    });
    const result = await response.json();
    if (!response.ok || !result.access_token)
      throw new Error("Spotify sign-in expired. Connect again.");
    return result.access_token as string;
  } finally {
    popup.close();
  }
}

async function pages<T>(
  path: string,
  token: string,
  signal: AbortSignal,
): Promise<T[] | null> {
  const entries: T[] = [];
  for (let offset = 0; ;) {
    const response = await fetch(
      `https://api.spotify.com/v1/${path}?limit=50&offset=${offset}`,
      {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      },
    );
    if (response.status === 429)
      throw new Error("Spotify rate limit reached. Try again later.");
    if (response.status === 401)
      throw new Error("Spotify access expired. Connect again.");
    if ([403, 404].includes(response.status) && path !== "me/playlists")
      return null;
    if (!response.ok)
      throw new Error(
        "Spotify couldn’t read your playlists. Check app access and retry.",
      );
    const page = await response.json();
    if (!Array.isArray(page.items) || (page.next && !page.items.length))
      throw new Error("Spotify returned incomplete playlist data.");
    entries.push(...page.items);
    if (!page.next) return entries;
    offset += page.items.length;
  }
}

// One-way, user-initiated sync. Never replace an existing playlist with half a page.
export async function syncPlaylists(
  token: string,
  signal: AbortSignal,
  save: (playlist: ImportedPlaylist) => Promise<void>,
  progress: (message: string) => void,
) {
  const lists = await pages<SpotifyList>("me/playlists", token, signal);
  if (!lists) throw new Error("Playlist access denied.");
  let imported = 0,
    skipped = 0,
    unavailable = 0;
  for (const [i, list] of lists.entries()) {
    progress(
      `Playlist ${i + 1} of ${lists.length} · ${list?.name || "Unavailable"}`,
    );
    if (!list || !/^[A-Za-z0-9]{22}$/.test(list.id)) {
      skipped++;
      continue;
    }
    const items = await pages<SpotifyEntry | null>(
      `playlists/${list.id}/items`,
      token,
      signal,
    );
    if (!items) {
      skipped++;
      continue;
    }
    const playlist = toPlaylist(
      list,
      items.map((row) =>
        row?.is_local ? null : (row?.item ?? row?.track ?? null),
      ),
      "account",
    );
    if (items.length && !playlist.songs.length) {
      skipped++;
      continue;
    }
    signal.throwIfAborted();
    await save(playlist);
    unavailable += playlist.skipped;
    imported++;
  }
  return { imported, skipped, unavailable };
}
