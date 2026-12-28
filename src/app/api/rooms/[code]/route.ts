import { readRoom, expireIfStale, snapshot } from "@/lib/rooms";
import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/rooms/[code] — fetch a room snapshot (state + members).
 */
export async function GET(
  _request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  try {
    const { code } = await ctx.params;

    const room = await readRoom(code);

    if (!room) {
      return NextResponse.json({ error: "Room not found" }, { status: 404 });
    }

    if (await expireIfStale(room)) {
      return NextResponse.json({ error: "Room expired" }, { status: 410 });
    }

    return NextResponse.json(snapshot(room));
  } catch (error) {
    console.error("Get room error:", error);
    return NextResponse.json(
      { error: "Failed to fetch room" },
      { status: 500 },
    );
  }
}
