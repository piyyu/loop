import { readRoom, expireIfStale, addMember, snapshot } from "@/lib/rooms";
import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/rooms/[code]/join — add a member to the room.
 * Body: { memberId, name? }
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await ctx.params;
    const { memberId, name } = await request.json();
    if (typeof memberId !== "string" || !memberId.trim()) {
      return NextResponse.json({ error: "memberId required" }, { status: 400 });
    }

    const room = await readRoom(code);

    if (!room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }
    if (await expireIfStale(room)) {
      return NextResponse.json({ error: "Room expired" }, { status: 410 });
    }

    const updated = await addMember(room, memberId, name || null);
    return NextResponse.json({ ...snapshot(updated), serverTime: Date.now() });
  } catch (error) {
    console.error("Join room error:", error);
    return NextResponse.json({ error: "Failed to join room" }, { status: 500 });
  }
}
