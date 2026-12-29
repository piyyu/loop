"use client";

import { create } from "zustand";
import {
  ClockSync,
  forgetRoom,
  getMemberIdentity,
  rememberRoom,
  type MemberIdentity,
} from "@/lib/room-client";
import {
  positionAt,
  type RoomControlAction,
  type RoomSnapshot,
  type SharedPlaybackState,
} from "@/types/room";

export type { RoomControlAction } from "@/types/room";

interface RoomMemberInfo {
  memberId: string;
  name: string | null;
}

interface RoomStore {
  room: RoomSnapshot["room"] | null;
  members: RoomMemberInfo[];
  state: SharedPlaybackState | null;
  clockOffsetMs: number;
  connected: boolean;
  joining: boolean;
  error: string | null;

  isInRoom: () => boolean;
  serverNow: () => number;
  expectedPositionMs: () => number;
  createRoom: () => Promise<boolean>;
  joinRoom: (code: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  sendAction: (action: RoomControlAction) => Promise<void>;

  // internals
  identityRef: MemberIdentity;
  applySnapshot: (snapshot: RoomSnapshot) => void;
  connect: (code: string) => void;
  disconnect: () => void;
}

const clockSync = new ClockSync();
let cleanup: (() => void) | undefined;
let session = 0;

export const useRoomStore = create<RoomStore>((set, get) => ({
  room: null,
  members: [],
  state: null,
  clockOffsetMs: 0,
  connected: false,
  joining: false,
  error: null,

  identityRef: { memberId: "", name: "Listener" },

  isInRoom: () => get().room !== null,

  serverNow: () => Date.now() + get().clockOffsetMs,

  expectedPositionMs: () => {
    const { state } = get();
    if (!state) return 0;
    return positionAt(state, get().serverNow());
  },

  createRoom: async () => {
    if (get().joining) return false;
    const identity = getMemberIdentity();
    set({ joining: true, error: null });

    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          hostMemberId: identity.memberId,
          hostName: identity.name,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not create room. Try again.");
      }

      const snapshot = (await res.json()) as RoomSnapshot;
      if (get().room && get().room?.code !== snapshot.room.code)
        void get().leaveRoom();
      set({ identityRef: identity });
      rememberRoom(snapshot.room.code);
      get().applySnapshot(snapshot);
      get().connect(snapshot.room.code);
      set({ joining: false });
      return true;
    } catch (error) {
      set({
        joining: false,
        error:
          error instanceof Error && error.name === "TimeoutError"
            ? "Room creation timed out. Check your connection and try again."
            : error instanceof Error
              ? error.message
              : "Could not create room. Try again.",
      });
      return false;
    }
  },

  joinRoom: async (code) => {
    if (get().joining) return false;
    const identity = getMemberIdentity();
    set({ joining: true, error: null });

    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(code.toUpperCase())}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            memberId: identity.memberId,
            name: identity.name,
          }),
        },
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        set({
          joining: false,
          error:
            res.status === 404
              ? "Room not found"
              : res.status === 410
                ? "Room expired"
                : data.error || "Could not join room",
        });
        return false;
      }

      const snapshot = (await res.json()) as RoomSnapshot;
      if (get().room && get().room?.code !== snapshot.room.code)
        void get().leaveRoom();
      set({ identityRef: identity });
      rememberRoom(snapshot.room.code);
      get().applySnapshot(snapshot);
      get().connect(snapshot.room.code);
      set({ joining: false });
      return true;
    } catch (error) {
      set({
        joining: false,
        error:
          error instanceof Error && error.name === "TimeoutError"
            ? "Joining timed out. Check your connection and try again."
            : "Could not join room. Check your connection and try again.",
      });
      return false;
    }
  },

  leaveRoom: async () => {
    const { room, identityRef } = get();
    if (!room) return;

    fetch(`/api/rooms/${encodeURIComponent(room.code)}/leave`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: identityRef.memberId }),
    }).catch(() => {
      // best-effort
    });

    forgetRoom();
    get().disconnect();
    set({ room: null, members: [], state: null, error: null });
  },

  sendAction: async (action) => {
    const { room, state } = get();
    if (!room || !state) return;

    const active = session;
    const retryable = [
      "play",
      "pause",
      "seek",
      "play-now",
      "add-to-queue",
    ].includes(action.type);
    set({ error: null });
    try {
      for (let attempt = 0; attempt < (retryable ? 3 : 1); attempt++) {
        const current = get();
        if (session !== active || current.room?.code !== room.code || !current.state)
          return;
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(room.code)}/state`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(10000),
            body: JSON.stringify({
              memberId: current.identityRef.memberId,
              expectedRev: current.state.rev,
              action,
            }),
          },
        );
        if (session !== active) return;
        if (res.status === 410 || res.status === 404) {
          get().disconnect();
          forgetRoom();
          set({
            room: null,
            members: [],
            state: null,
            error: "Room no longer exists",
          });
          return;
        }
        if (res.status === 403) {
          set({ error: "You are no longer in this room. Join again." });
          return;
        }
        if (!res.ok && res.status !== 409) throw new Error("Room update failed");
        const data: { state: SharedPlaybackState | null } = await res.json();
        if (session !== active || !data.state) return;
        get().applySnapshot({ room, members: get().members, state: data.state });
        if (res.status !== 409) return;
        if (!retryable || attempt === 2) {
          if (action.type !== "skip")
            set({ error: "Another listener updated playback. Try again." });
          return;
        }
      }
    } catch {
      if (session === active)
        set({ error: "Could not update playback. Try again." });
    }
  },

  applySnapshot: (snapshot) => {
    const previous = get();
    if (
      previous.room?.code === snapshot.room.code &&
      snapshot.state.rev < (previous.state?.rev ?? -1)
    )
      return;
    const { room, state, members, serverTime } = snapshot;
    set({
      room,
      state,
      members,
      connected: true,
      ...(serverTime !== undefined && {
        clockOffsetMs: serverTime - Date.now(),
      }),
    });
  },

  connect: (code) => {
    get().disconnect();
    const active = session;
    const url = `/api/rooms/${encodeURIComponent(code)}`;
    const gone = () => {
      if (session !== active) return;
      get().disconnect();
      forgetRoom();
      set({ room: null, members: [], state: null, error: "Room closed" });
    };

    // Event streams can be buffered or dropped by a host or mobile browser.
    // Poll only while missing a healthy stream or when returning to the app.
    let healthyUntil = 0;
    let pending = false;
    const poll = async () => {
      if (pending || Date.now() < healthyUntil || session !== active) return;
      pending = true;
      try {
        const res = await fetch(url, {
          cache: "no-store",
          signal: AbortSignal.timeout(7000),
        });
        if (res.status === 404 || res.status === 410) return gone();
        if (!res.ok) throw new Error("Room unavailable");
        const snapshot: RoomSnapshot = await res.json();
        if (session === active && Date.now() >= healthyUntil)
          get().applySnapshot(snapshot);
      } catch {
        if (session === active && Date.now() >= healthyUntil)
          set({ connected: false });
      } finally {
        pending = false;
      }
    };
    const refresh = () => {
      if (!document.hidden) {
        healthyUntil = 0;
        void poll();
      }
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(poll, 1500);
    const events =
      typeof EventSource !== "undefined"
        ? new EventSource(url + "/events")
        : null;
    const heartbeat = () => {
      healthyUntil = Date.now() + 15000;
      if (session === active && !get().connected) set({ connected: true });
    };
    events?.addEventListener("snapshot", (event) => {
      if (session !== active) return;
      try {
        const snapshot = JSON.parse(event.data) as RoomSnapshot;
        get().applySnapshot(snapshot);
        heartbeat();
      } catch {
        healthyUntil = 0;
      }
    });
    events?.addEventListener("heartbeat", heartbeat);
    events?.addEventListener("gone", gone);
    events?.addEventListener("error", () => {
      healthyUntil = 0;
      void poll();
    });
    clockSync.start((clockOffsetMs) => {
      if (session === active) set({ clockOffsetMs });
    });
    cleanup = () => {
      events?.close();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      clockSync.stop();
    };
  },

  disconnect: () => {
    session++;
    cleanup?.();
    cleanup = undefined;
    set({ connected: false });
  },
}));
