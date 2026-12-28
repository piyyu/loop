import { readRoom, removeMember } from "@/lib/rooms";
import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/rooms/[code]/leave — remove a member from the room.
 * Body: { memberId }
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await ctx.params;
    const { memberId } = await request.json();
    if (!memberId) {
      return NextResponse.json({ error: "memberId required" }, { status: 400 });
    }

    const room = await readRoom(code);

    if (!room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }

    await removeMember(room, memberId);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Leave room error:", error);
    return NextResponse.json(
      { error: "Failed to leave room" },
      { status: 500 },
    );
  }
}
