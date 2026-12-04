import { getHead } from "@chain/db";
import { subscribe } from "@/lib/realtime";
import { ipHash } from "@/lib/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Open streams per IP and in total: one browser needs 1-2, so this only stops floods.
const PER_IP = 8;
const TOTAL = Number(process.env.SSE_MAX_CONNECTIONS ?? 5000);
const g = globalThis as unknown as { __sse?: { total: number; byIp: Map<string, number> } };
const conns = (g.__sse ??= { total: 0, byIp: new Map() });

export async function GET(req: Request) {
  const who = ipHash(req);
  if ((conns.byIp.get(who) ?? 0) >= PER_IP || conns.total >= TOTAL) {
    return new Response("too many open streams", { status: 429, headers: { "Retry-After": "30" } });
  }
  conns.total++;
  conns.byIp.set(who, (conns.byIp.get(who) ?? 0) + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    conns.total--;
    const n = (conns.byIp.get(who) ?? 1) - 1;
    if (n > 0) conns.byIp.set(who, n);
    else conns.byIp.delete(who);
  };

  const enc = new TextEncoder();
  let cleanup = () => release();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      controller.enqueue(enc.encode("retry: 3000\n\n"));
      send("head", await getHead());
      const unsubscribe = await subscribe((msg) => send(msg.event, msg.data));
      const ping = setInterval(() => {
        if (!closed) controller.enqueue(enc.encode(": ping\n\n"));
      }, 25_000);

      let done = false;
      cleanup = () => {
        if (done) return;
        done = true;
        closed = true;
        release();
        clearInterval(ping);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", () => cleanup());
      if (req.signal.aborted) cleanup();
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
