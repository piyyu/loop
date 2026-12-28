import { parseEmbed, playlistId } from "@/lib/spotify-playlist";

// Only request a canonical Spotify embed. Never follow an arbitrary pasted URL.
export async function POST(request: Request) {
  const input = await request.json().catch(() => null);
  const id = typeof input?.url === "string" && playlistId(input.url);
  if (!id)
    return Response.json(
      { error: "Paste a Spotify playlist link or playlist URI." },
      { status: 400 },
    );
  try {
    const response = await fetch(
      "https://open.spotify.com/embed/playlist/" + id,
      {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
      },
    );
    if (response.status === 429)
      return Response.json(
        { error: "Spotify is busy. Try again in a few minutes." },
        { status: 429 },
      );
    if (!response.ok)
      return Response.json(
        {
          error: "Spotify couldn’t open that playlist. Check that it’s public.",
        },
        { status: 422 },
      );
    const playlist = parseEmbed(await response.text(), id);
    if (!playlist.songs.length)
      return Response.json(
        {
          error:
            "No songs are visible. Check that the playlist is public and contains music.",
        },
        { status: 422 },
      );
    return Response.json({ playlist });
  } catch {
    return Response.json(
      {
        error:
          "Couldn’t read this playlist from Spotify. Check the link or try again later.",
      },
      { status: 502 },
    );
  }
}
