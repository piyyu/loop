import { generateRoomCode, createRoom, snapshot } from "@/lib/rooms";
import { NextRequest, NextResponse } from "next/server";

/**
 * POST /api/rooms — create a new listen-together room.
 * Body: { hostMemberId, hostName? }
 */
export async function POST(request: NextRequest) {
  try {
    const { hostMemberId, hostName } = await request.json();
    if (typeof hostMemberId !== "string" || !hostMemberId.trim()) {
      return NextResponse.json(
        { error: "hostMemberId required" },
        { status: 400 },
      );
    }

    // Retry on the (unlikely) code collision
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateRoomCode();
      try {
        const room = await createRoom(code, hostMemberId, hostName || null);
        return NextResponse.json({ ...snapshot(room), serverTime: Date.now() });
      } catch (err) {
        // Unique constraint violation on code — retry with a new code
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002" &&
          attempt < 4
        ) {
          continue;
        }
        throw err;
      }
    }

    return NextResponse.json(
      { error: "Could not allocate room code" },
      { status: 500 },
    );
  } catch (error) {
    console.error("Create room error:", error);
    return NextResponse.json(
      {
        error: "Room service is unavailable. Check the database connection and Room tables, then try again.",
      },
      { status: 503 },
    );
  }
}
