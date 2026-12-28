import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(name, ctx, next) {
    if (name === "@/lib/spotify-playlist" || name === "./spotify-playlist")
      return next(
        new URL("../src/lib/spotify-playlist.ts", import.meta.url).href,
        ctx,
      );
    return next(name, ctx);
  },
});
const { playlistId } = await import("../src/lib/spotify-playlist.ts");
const { POST } = await import("../src/app/api/spotify/import-public/route.ts");
const { syncPlaylists, authorize, callbackUrl } =
  await import("../src/lib/spotify-sync.ts");
const first = "A".repeat(22),
  second = "B".repeat(22);
const track = {
  id: "C".repeat(22),
  name: "Sample",
  artists: [{ name: "Example" }],
  duration_ms: 60123,
};
const post = (url) =>
  POST(
    new Request("https://loop.invalid", {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  );

test("accepts Spotify links and URIs only", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    assert.fail("invalid link caused a request"),
  );
  assert.equal(playlistId("spotify:playlist:" + first), first);
  assert.equal(
    playlistId(
      "https://open.spotify.com/intl-en/playlist/" + first + "?si=foo",
    ),
    first,
  );
  for (const url of [
    null,
    "https://open.spotify.com/track/" + first,
    "https://example.com/playlist/" + first,
    "https://open.spotify.com/playlist/short",
  ]) {
    assert.equal((await post(url)).status, 400);
  }
});
test("public import preserves repeated songs and order, skips episodes and discards audio fields", async (t) => {
  const entry = {
    title: "Sample",
    subtitle: "Artist",
    uri: "spotify:track:" + track.id,
    duration: 12345,
    audioPreview: "never-copy-this",
  };
  const entity = {
    name: "List",
    trackList: [entry, null, { uri: "spotify:episode:" + first }, entry],
  };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "https://open.spotify.com/embed/playlist/" + first);
    return new Response(
      '<script id="__NEXT_DATA__">' +
        JSON.stringify({
          props: { pageProps: { state: { data: { entity } } } },
        }) +
        "</script>",
    );
  });
  const { playlist } = await (await post("spotify:playlist:" + first)).json();
  assert.deepEqual(
    playlist.songs.map((s) => s.trackNumber),
    [1, 2],
  );
  assert.equal(playlist.skipped, 2);
  assert.equal(playlist.songs[0].duration, 12345);
  assert.ok(!JSON.stringify(playlist).includes("never-copy-this"));
});
test("account sync reads all pages and reports inaccessible lists and tracks", async (t) => {
  const pages = [
    { items: [{ id: first, name: "One" }], next: "next" },
    { items: [{ id: second, name: "Two" }] },
    { items: [{ item: track }, null], next: "next" },
    { items: [{ track }, { item: { type: "episode" } }] },
    null,
  ];
  const saved = [];
  const urls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.headers.Authorization, "Bearer test");
    urls.push(url);
    const page = pages.shift();
    return page ? Response.json(page) : new Response(null, { status: 403 });
  });
  const result = await syncPlaylists(
    "test",
    new AbortController().signal,
    (p) => saved.push(p),
    () => {},
  );
  assert.equal(pages.length, 0);
  assert.match(urls[1], /offset=1$/);
  assert.match(urls[3], /offset=2$/);
  assert.equal(saved[0].songs.length, 2);
  assert.deepEqual(result, { imported: 1, skipped: 1, unavailable: 2 });
});
test("rate limit on later page never replaces a playlist with a partial result", async (t) => {
  const responses = [
    Response.json({ items: [{ id: first, name: "List" }] }),
    Response.json({ items: [{ item: track }], next: "next" }),
    new Response(null, { status: 429 }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  await assert.rejects(
    syncPlaylists(
      "test",
      new AbortController().signal,
      () => assert.fail(),
      () => {},
    ),
    /rate limit/,
  );
});
test("sign-in validates popup, callback origin and state before exchanging the code", async (t) => {
  const origin = "http://localhost:3000";
  const redirect = callbackUrl(origin);
  assert.equal(redirect.href, "http://127.0.0.1:3000/api/spotify/callback");
  const browser = new EventTarget();
  const popup = {
    closed: false,
    close() {
      this.closed = true;
    },
    location: {
      set href(url) {
        const params = new URL(url).searchParams;
        const state = params.get("state");
        assert.equal(params.get("code_challenge_method"), "S256");
        assert.equal(params.get("redirect_uri"), redirect.href);
        const send = (source, origin, data) =>
          browser.dispatchEvent(
            Object.assign(new Event("message"), { source, origin, data }),
          );
        send({}, redirect.origin, { state, code: "invalid" });
        send(popup, "https://invalid.example", { state, code: "invalid" });
        send(popup, redirect.origin, { state: "wrong", code: "invalid" });
        send(popup, redirect.origin, { state, code: "verified" });
      },
    },
  };
  globalThis.window = Object.assign(browser, {
    isSecureContext: true,
    open: () => popup,
  });
  globalThis.location = new URL(origin);
  t.after(() => {
    delete globalThis.window;
    delete globalThis.location;
  });
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    assert.equal(url, "https://accounts.spotify.com/api/token");
    assert.equal(body.get("code"), "verified");
    assert.ok(body.get("code_verifier").length >= 43);
    return Response.json({ access_token: "session" });
  });
  assert.equal(
    await authorize("client", new AbortController().signal),
    "session",
  );
  assert.ok(popup.closed);
});
