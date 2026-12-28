import { readRoom, expireIfStale, snapshot } from "@/lib/rooms";
import { NextRequest } from "next/server";

const POLL_INTERVAL_MS = 650;

/** One outstanding query per listener. Always tear down on abort or stream cancellation. */
export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const encoder = new TextEncoder();
  let stop: () => void;
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let timer: ReturnType<typeof setTimeout>;
      let signature = "";
      let lastMessage = 0;
      stop = () => {
        closed = true;
        clearTimeout(timer);
        request.signal.removeEventListener("abort", close);
      };
      function close() {
        if (closed) return;
        stop();
        controller.close();
      }
      function send(event: string, data: unknown) {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
        lastMessage = Date.now();
      }
      async function poll() {
        if (closed) return;
        try {
          const room = await readRoom(code);
          if (closed) return;
          if (!room || (await expireIfStale(room))) {
            send("gone", {});
            close();
            return;
          }
          const next = JSON.stringify([room.rev, room.members]);
          if (signature !== next) {
            signature = next;
            send("snapshot", snapshot(room));
          } else if (Date.now() - lastMessage > 10000) {
            send("heartbeat", {});
          }
          if (!closed) timer = setTimeout(poll, POLL_INTERVAL_MS);
        } catch (error) {
          console.error("Room events poll error:", error);
          close(); // EventSource reconnects and the client falls back to snapshots
        }
      }
      if (request.signal.aborted) return close();
      request.signal.addEventListener("abort", close);
      void poll();
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
