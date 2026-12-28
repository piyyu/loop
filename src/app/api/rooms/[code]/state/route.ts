import {
  readRoom,
  expireIfStale,
  writeState,
  serializeState,
} from "@/lib/rooms";
import { NextRequest, NextResponse } from "next/server";
import {
  positionAt,
  type QueuedSong,
  type RoomControlAction,
  type SharedPlaybackState,
} from "@/types/room";

function validSong(song: QueuedSong) {
  return (
    song &&
    typeof song.id === "string" &&
    song.id.length > 0 &&
    typeof song.title === "string" &&
    typeof song.artist === "string" &&
    Number.isFinite(song.duration) &&
    song.duration >= 0 &&
    (song.streamUrl == null || typeof song.streamUrl === "string")
  );
}

function validAction(action: RoomControlAction) {
  switch (action?.type) {
    case "play":
    case "pause":
    case "toggle":
    case "skip":
      return true;
    case "seek":
      return Number.isFinite(action.positionMs);
    case "play-now":
      return (
        validSong(action.song) &&
        (action.queueAfter === undefined ||
          (Array.isArray(action.queueAfter) &&
            action.queueAfter.every(validSong)))
      );
    case "add-to-queue":
      return validSong(action.song);
    case "remove-from-queue":
      return Number.isInteger(action.index) && action.index >= 0;
    default:
      return false;
  }
}

/**
 * POST /api/rooms/[code]/state — apply a control action (everyone controls).
 * Serialized by an optimistic rev lock; last write wins.
 * Body: { memberId, expectedRev, action }
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await ctx.params;
    const { memberId, expectedRev, action } = await request.json();

    if (
      typeof memberId !== "string" ||
      !memberId ||
      !Number.isInteger(expectedRev) ||
      !validAction(action)
    ) {
      return NextResponse.json(
        { error: "Invalid room action" },
        { status: 400 },
      );
    }

    const room = await readRoom(code);

    if (!room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }
    if (await expireIfStale(room)) {
      return NextResponse.json({ error: "Room expired" }, { status: 410 });
    }

    if (!room.members.some((member) => member.memberId === memberId)) {
      return NextResponse.json(
        { error: "Join this room first" },
        { status: 403 },
      );
    }
    const current = serializeState(room.state);
    if (room.rev !== expectedRev) {
      // Someone wrote first — hand back the latest so the client can retry
      return NextResponse.json(
        { conflict: true, state: { ...current, rev: room.rev } },
        { status: 409 },
      );
    }

    const now = Date.now();
    const nextState = applyAction(current, action, now);
    // Persist the incremented rev so SSE readers stay consistent
    nextState.rev = room.rev + 1;

    if (!(await writeState(room, nextState))) {
      const latest = await readRoom(code);
      return NextResponse.json(
        {
          conflict: true,
          state: latest
            ? { ...serializeState(latest.state), rev: latest.rev }
            : null,
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      state: nextState,
    });
  } catch (error) {
    console.error("Room state update error:", error);
    return NextResponse.json(
      { error: "Failed to update room state" },
      { status: 500 },
    );
  }
}

function applyAction(
  state: SharedPlaybackState,
  action: RoomControlAction,
  nowMs: number,
): SharedPlaybackState {
  const next: SharedPlaybackState = { ...state, queue: [...state.queue] };
  const currentPosition = positionAt(state, nowMs);

  switch (action.type) {
    case "play": {
      if (!next.current) break;
      const resumePos = next.isPlaying
        ? currentPosition
        : (next.pausedPositionMs ?? 0);
      next.isPlaying = true;
      next.startedAt = nowMs - resumePos;
      next.pausedPositionMs = null;
      break;
    }

    case "pause":
    case "toggle": {
      if (action.type === "toggle" && !next.isPlaying) {
        return applyAction(next, { type: "play" }, nowMs);
      }
      if (!next.current || !next.isPlaying) break;
      next.pausedPositionMs = currentPosition;
      next.isPlaying = false;
      next.startedAt = null;
      break;
    }

    case "seek": {
      if (!next.current) break;
      const pos = Math.max(
        0,
        Math.min(action.positionMs, next.current.duration || Infinity),
      );
      if (next.isPlaying) {
        next.startedAt = nowMs - pos;
      } else {
        next.pausedPositionMs = pos;
      }
      break;
    }

    case "skip": {
      if (next.queue.length === 0) {
        next.current = null;
        next.isPlaying = false;
        next.startedAt = null;
        next.pausedPositionMs = null;
        break;
      }
      next.current = next.queue[0];
      next.queue = next.queue.slice(1);
      next.isPlaying = true;
      next.startedAt = nowMs;
      next.pausedPositionMs = null;
      break;
    }

    case "play-now": {
      next.current = action.song;
      next.isPlaying = true;
      next.startedAt = nowMs;
      next.pausedPositionMs = null;
      const upcoming = action.queueAfter ?? next.queue;
      next.queue = upcoming.filter((s) => s.id !== action.song.id);
      break;
    }

    case "add-to-queue": {
      if (!next.current)
        return applyAction(
          next,
          { type: "play-now", song: action.song },
          nowMs,
        );
      if (next.queue.some((s) => s.id === action.song.id)) break;
      if (next.current?.id === action.song.id) break;
      next.queue.push(action.song);
      break;
    }

    case "remove-from-queue": {
      next.queue.splice(action.index, 1);
      break;
    }
  }

  return next;
}
