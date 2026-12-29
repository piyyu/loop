// Run with Node 24: node --test tests/room-sync.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Resolve the app's TypeScript alias and give each simulated browser its own stores.
registerHooks({
  resolve(name, context, next) {
    if (!name.startsWith("@/"))
      return next(name === "next/server" ? "next/server.js" : name, context);
    const url = new URL(`../src/${name.slice(2)}.ts`, import.meta.url);
    url.search = new URL(context.parentURL).search;
    return { shortCircuit: true, url: url.href };
  },
});

const { emptyRoomState } = await import("../src/types/room.ts");
const { GET: events } =
  await import("../src/app/api/rooms/[code]/events/route.ts");
const { POST: update } =
  await import("../src/app/api/rooms/[code]/state/route.ts");
const ctx = { params: Promise.resolve({ code: "TEST" }) };
const endpoint = "https://example.invalid/api/rooms/TEST";
const song = (id) => ({ id, title: id, artist: "Test", duration: 60000 });

async function listener(memberId) {
  const { usePlayerStore } = await import(
    `../src/stores/player-store.ts?${memberId}`
  );
  const { useRoomStore } = await import(
    `../src/stores/room-store.ts?${memberId}`
  );
  const { followRoom } = await import(
    `../src/hooks/useRoomSync.ts?${memberId}`
  );
  const { registerAudioElement } = await import(
    `../src/lib/audio-registry.ts?${memberId}`
  );
  let position = 0;
  let started = Date.now();
  const audio = {
    readyState: 4,
    duration: 60,
    get currentTime() {
      return (
        position +
        (usePlayerStore.getState().isPlaying
          ? (Date.now() - started) / 1000
          : 0)
      );
    },
    set currentTime(value) {
      position = value;
      started = Date.now();
    },
  };
  registerAudioElement(audio);
  useRoomStore.setState({
    sendAction: () => assert.fail("A snapshot echoed a control"),
  });
  const stream = await events(new Request(endpoint), ctx);
  const reader = stream.body.getReader();
  return {
    audio,
    player: usePlayerStore.getState,
    close: () => reader.cancel(),
    async read() {
      const { value } = await reader.read();
      const snapshot = JSON.parse(
        new TextDecoder().decode(value).split("data: ")[1],
      );
      useRoomStore.getState().applySnapshot(snapshot);
      audio.currentTime = audio.currentTime;
      followRoom();
    },
    async control(action) {
      const expectedRev = useRoomStore.getState().state.rev;
      return update(
        new Request(endpoint, {
          method: "POST",
          body: JSON.stringify({ memberId, expectedRev, action }),
        }),
        ctx,
      );
    },
  };
}

test(
  "two listeners follow transport without echoing writes or double-skipping",
  { timeout: 10000 },
  async (t) => {
    let row = {
      id: "room",
      code: "TEST",
      hostMemberId: "A",
      rev: 0,
      lastActiveAt: new Date(),
      state: emptyRoomState(),
      members: [{ memberId: "A" }, { memberId: "B" }],
    };
    globalThis.prisma = {
      room: {
        findUnique: async () => row,
        deleteMany: async () => ({ count: 0 }),
        updateMany: async ({ where, data }) => {
          if (where.rev !== row.rev) return { count: 0 };
          row = { ...row, state: data.state, rev: row.rev + 1 };
          return { count: 1 };
        },
      },
    };
    t.after(() => {
      delete globalThis.prisma;
    });
    const a = await listener("A");
    t.after(a.close);
    await a.read();
    assert.equal(
      (
        await a.control({
          type: "play-now",
          song: song("one"),
          queueAfter: [song("two"), song("three")],
        })
      ).status,
      200,
    );
    const b = await listener("B");
    t.after(b.close);
    const readBoth = () => Promise.all([a.read(), b.read()]);
    await readBoth();
    assert.equal(b.player().isPlaying, true);
    assert.equal(b.player().currentSong.id, "one");
    assert.equal((await b.control({ type: "pause" })).status, 200);
    await readBoth();
    assert.equal(a.player().isPlaying, false);
    assert.equal(
      (await a.control({ type: "seek", positionMs: 18000 })).status,
      200,
    );
    await readBoth();
    assert.equal(a.audio.currentTime, 18);
    assert.equal(b.audio.currentTime, 18);
    assert.equal((await b.control({ type: "play" })).status, 200);
    await readBoth();
    assert.ok(
      a.audio.currentTime >= 18 &&
        Math.abs(a.audio.currentTime - b.audio.currentTime) < 0.2,
    );
    const writes = await Promise.all([
      a.control({ type: "skip" }),
      b.control({ type: "skip" }),
    ]);
    assert.deepEqual(writes.map((r) => r.status).sort(), [200, 409]);
    await readBoth();
    assert.equal(a.player().currentSong.id, "two");
    assert.equal(b.player().currentSong.id, "two");
    assert.equal(row.rev, 5);
    assert.equal(
      (
        await a.control({
          type: "play-now",
          song: song("last"),
          queueAfter: [],
        })
      ).status,
      200,
    );
    await readBoth();
    assert.equal((await b.control({ type: "skip" })).status, 200);
    await readBoth();
    assert.equal(a.player().currentSong, null);
    assert.equal(b.player().isPlaying, false);
  },
);

test("a missing room closes the stream on the first poll", async () => {
  globalThis.prisma = { room: { findUnique: async () => null } };
  const stream = await events(new Request(endpoint), ctx);
  assert.match(await stream.text(), /event: gone/);
  delete globalThis.prisma;
});

test("polling recovers playback and old responses cannot restore a departed room", async (t) => {
  const { useRoomStore } = await import("../src/stores/room-store.ts?fallback");
  const { applySnapshot, connect, sendAction, leaveRoom, disconnect } =
    useRoomStore.getState();
  const previousDocument = globalThis.document;
  const previousSource = globalThis.EventSource;
  globalThis.document = new EventTarget();
  globalThis.EventSource = undefined;
  t.after(() => {
    disconnect();
    globalThis.document = previousDocument;
    globalThis.EventSource = previousSource;
  });
  const snapshot = {
    room: { code: "TEST", hostMemberId: "A" },
    members: [{ memberId: "A" }],
    state: { ...emptyRoomState(), rev: 4 },
  };
  const delayed = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/state")) return delayed.promise;
    if (url.endsWith("/leave")) return Response.json({});
    if (url === "/api/time") return Response.json({ t: Date.now() });
    assert.equal(url, "/api/rooms/TEST");
    return Response.json({ ...snapshot, state: { ...snapshot.state, rev: 5 } });
  });
  applySnapshot(snapshot);
  connect("TEST");
  document.dispatchEvent(new Event("visibilitychange"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(useRoomStore.getState().state.rev, 5);
  applySnapshot(snapshot);
  assert.equal(useRoomStore.getState().state.rev, 5);
  const pending = sendAction({ type: "play" });
  await leaveRoom();
  delayed.resolve(Response.json({ state: { ...snapshot.state, rev: 6 } }));
  await pending;
  assert.equal(useRoomStore.getState().room, null);
});

test("development rooms support two listeners when database credentials fail", async (t) => {
  const original = { ...process.env };
  process.env.NODE_ENV = "development";
  process.env.DATABASE_URL = "postgresql://example.invalid";
  globalThis.prisma = {
    room: {
      findFirst: async () => {
        throw Object.assign(new Error("Database endpoint unavailable"), {
          code: "XX000",
        });
      },
    },
  };
  t.after(() => {
    delete globalThis.prisma;
    delete globalThis.loopDevelopmentRooms;
    for (const key of ["NODE_ENV", "DATABASE_URL"]) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });
  const { POST: create } = await import("../src/app/api/rooms/route.ts");
  const { POST: join } =
    await import("../src/app/api/rooms/[code]/join/route.ts");
  const { POST: leave } =
    await import("../src/app/api/rooms/[code]/leave/route.ts");
  const { GET: get } = await import("../src/app/api/rooms/[code]/route.ts");
  const post = (body) =>
    new Request(endpoint, { method: "POST", body: JSON.stringify(body) });
  const created = await (await create(post({ hostMemberId: "A" }))).json();
  assert.equal(created.room.temporary, true);
  const context = { params: Promise.resolve({ code: created.room.code }) };
  const joined = await (await join(post({ memberId: "B" }), context)).json();
  assert.equal(joined.members.length, 2);
  assert.equal(joined.room.temporary, true);
  const stream = await events(new Request(endpoint), context);
  const reader = stream.body.getReader();
  t.after(() => reader.cancel());
  const read = async () =>
    JSON.parse(
      new TextDecoder().decode((await reader.read()).value).split("data: ")[1],
    );
  assert.equal((await read()).room.temporary, true);
  const play = (memberId) =>
    update(
      post({
        memberId,
        expectedRev: 0,
        action: { type: "play-now", song: song("example") },
      }),
      context,
    );
  const responses = await Promise.all([play("A"), play("B")]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await read()).state.current.id, "example");
  const control = async (memberId, expectedRev, action) => {
    const response = await update(
      post({ memberId, expectedRev, action }),
      context,
    );
    assert.equal(response.status, 200);
    return (await response.json()).state;
  };
  const queued = await control("B", 1, {
    type: "add-to-queue",
    song: song("guest-pick"),
  });
  assert.equal(queued.current.id, "example");
  const played = await control("A", 2, {
    type: "play-now",
    song: song("another"),
  });
  assert.deepEqual(
    played.queue.map((s) => s.id),
    ["guest-pick"],
  );
  const advanced = await control("B", 3, { type: "skip" });
  assert.equal(advanced.current.id, "guest-pick");
  assert.equal((await leave(post({ memberId: "B" }), context)).status, 200);
  assert.equal((await play("B")).status, 403);
  const latest = await (await get(new Request(endpoint), context)).json();
  assert.equal(latest.members.length, 1);
  assert.equal(latest.state.rev, 4);
  process.env.NODE_ENV = "production";
  const { readRoom } = await import("../src/lib/rooms.ts");
  globalThis.prisma.room.findUnique = async () => null;
  assert.equal(await readRoom(created.room.code), null);
});

test("production reports a database outage when creating a room", async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  globalThis.prisma = {
    room: {
      create: async () => {
        throw Object.assign(new Error("Database endpoint unavailable"), {
          code: "XX000",
        });
      },
    },
  };
  t.after(() => {
    delete globalThis.prisma;
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  const { POST } = await import("../src/app/api/rooms/route.ts");
  const response = await POST(
    new Request(endpoint, {
      method: "POST",
      body: JSON.stringify({ hostMemberId: "listener" }),
    }),
  );
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /database connection/i);
});

test("production creates and joins a persistent room", async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  let row;
  globalThis.prisma = {
    room: {
      create: async ({ data }) => {
        row = {
          id: "persistent",
          code: data.code,
          hostMemberId: data.hostMemberId,
          lastActiveAt: new Date(),
          rev: 0,
          state: data.state,
          members: [data.members.create],
        };
        return row;
      },
      findUnique: async ({ where }) =>
        where.code === row?.code ? row : null,
      update: async ({ data }) => {
        row = {
          ...row,
          members: [...row.members, data.members.upsert.create],
          lastActiveAt: data.lastActiveAt,
        };
        return row;
      },
    },
  };
  t.after(() => {
    delete globalThis.prisma;
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  const { POST: create } = await import("../src/app/api/rooms/route.ts");
  const { POST: join } =
    await import("../src/app/api/rooms/[code]/join/route.ts");
  const request = (body) =>
    new Request(endpoint, {
      method: "POST",
      body: JSON.stringify(body),
    });
  const created = await create(request({ hostMemberId: "host" }));
  assert.equal(created.status, 200);
  const first = await created.json();
  assert.equal(first.room.temporary, undefined);
  const joined = await join(request({ memberId: "guest" }), {
    params: Promise.resolve({ code: first.room.code }),
  });
  assert.equal(joined.status, 200);
  assert.equal((await joined.json()).members.length, 2);
});

test("a queue update retries a revision conflict without repeating a skip", async (t) => {
  const { useRoomStore } = await import("../src/stores/room-store.ts?retry");
  const snap = (rev) => ({
    room: { code: "TEST", hostMemberId: "A" },
    members: [{ memberId: "A", name: "A" }],
    state: { ...emptyRoomState(), rev },
  });
  useRoomStore.setState({ identityRef: { memberId: "A", name: "A" } });
  useRoomStore.getState().applySnapshot(snap(0));
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    calls++;
    const body = JSON.parse(options.body);
    assert.equal(body.expectedRev, calls - 1);
    return calls === 1
      ? Response.json({ state: snap(1).state }, { status: 409 })
      : Response.json({ state: snap(2).state });
  });
  await useRoomStore.getState().sendAction({
    type: "add-to-queue",
    song: song("queued"),
  });
  assert.equal(calls, 2);
  assert.equal(useRoomStore.getState().state.rev, 2);
  calls = 0;
  useRoomStore.setState({ room: null, state: null });
  useRoomStore.getState().applySnapshot(snap(0));
  await useRoomStore.getState().sendAction({ type: "skip" });
  assert.equal(calls, 1);
});
