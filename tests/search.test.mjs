// Run with node --test tests/search.test.mjs on Node 24.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Resolve the app's TS aliases without spinning up Next or an external database.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier.startsWith("@/"))
      return next(
        new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href,
        context,
      );
    if (specifier === "./jiosaavn-provider")
      return next("./jiosaavn-provider.ts", context);
    return next(specifier, context);
  },
});

process.env.DATABASE_URL = "postgres://mock.invalid/test";
process.env.NEXT_PUBLIC_MUSIC_PROVIDER = "jiosaavn";
const db = { findMany: async () => [] };
globalThis.prisma = { song: db };
const { GET } = await import("../src/app/api/music/search/route.ts");

function search() {
  return GET(
    new Request("https://loop.invalid/api/music/search?q=Test%20%20%26%20Co"),
  );
}

test("legacy search merges fresh catalog URLs into library matches", async (t) => {
  process.env.NEXT_PUBLIC_JIOSAAVN_API_URL = "https://legacy.invalid/";
  t.mock.method(db, "findMany", async () => [
    { id: "saved", title: "Sample", artist: "Test & Co", match: null },
  ]);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "https://legacy.invalid/result/?query=Test%20%26%20Co");
    return Response.json([
      {
        id: "a",
        song: "Sample",
        primary_artists: "Test &amp; Co",
        media_url: "https://sample.invalid/test",
      },
    ]);
  });
  const { songs } = await (await search()).json();
  assert.equal(songs.length, 1);
  assert.equal(songs[0].id, "saved");
  assert.equal(songs[0].streamUrl, "https://sample.invalid/test");
});

test("modern catalog works with no library, mixed entries and multiple qualities", async (t) => {
  process.env.NEXT_PUBLIC_JIOSAAVN_API_URL = "https://saavn.sumit.co";
  t.mock.method(db, "findMany", async () => {
    throw new Error("offline");
  });
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(new URL(url).pathname, "/api/search/songs");
    return Response.json({
      success: true,
      data: {
        results: [
          null,
          {
            id: "a",
            name: "Sample",
            artists: { primary: [{ name: "Test" }, { name: "Co" }] },
            album: { name: "Test Album" },
            duration: 125,
            image: [{ url: "https://sample.invalid/art", quality: "500x500" }],
            downloadUrl: [
              { url: "https://sample.invalid/high", quality: "320kbps" },
              { url: "https://sample.invalid/low", quality: "96kbps" },
            ],
          },
        ],
      },
    });
  });
  const { songs } = await (await search()).json();
  assert.equal(songs.length, 1);
  assert.equal(songs[0].streamUrl, "https://sample.invalid/high");
  assert.equal(songs[0].artist, "Test, Co");
  assert.equal(songs[0].duration, 125000);
  assert.equal(songs[0].album, "Test Album");
});

test("empty searches and provider failures have different responses", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json([]),
  );
  assert.deepEqual(await (await search()).json(), { songs: [] });
  fetch.mock.mockImplementation(
    async () => new Response(null, { status: 429 }),
  );
  assert.equal((await search()).status, 503);
  fetch.mock.mockImplementation(async () =>
    Response.json({ error: "unavailable" }),
  );
  assert.equal((await search()).status, 503);
  t.mock.method(db, "findMany", async () => [{ id: "saved" }]);
  assert.equal((await (await search()).json()).libraryOnly, true);
});

test("catalog lookup starts immediately and respects request cancellation", async (t) => {
  const abort = new AbortController();
  const library = Promise.withResolvers();
  t.mock.method(db, "findMany", () => library.promise);
  const fetch = t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    await new Promise((resolve) =>
      signal.addEventListener("abort", resolve, { once: true }),
    );
    signal.throwIfAborted();
  });
  const response = GET(
    new Request("https://loop.invalid/api/music/search?q=test", {
      signal: abort.signal,
    }),
  );
  assert.equal(fetch.mock.callCount(), 1);
  abort.abort();
  library.resolve([]);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal((await response).status, 503);
});
