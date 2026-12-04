import { exportRange, getHead } from "@chain/db";
import { error } from "@/lib/server";

export const dynamic = "force-dynamic";

const MAX_RANGE = 5000;

/** JSONL, oldest first. Every line can be re-hashed with the public rules. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const head = await getHead();
  const from = Math.max(1, Number(url.searchParams.get("from")) || 1);
  const to = Math.min(head.position, Number(url.searchParams.get("to")) || from + MAX_RANGE - 1, from + MAX_RANGE - 1);
  if (to < from) {
    return new Response("", { headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } });
  }
  if (to - from >= MAX_RANGE) return error(400, "range_too_large", `Max ${MAX_RANGE} links per request.`);
  const lines = await exportRange(from, to);
  const body = lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Content-Disposition": `inline; filename="the-biggest-chain-${from}-${to}.jsonl"`,
      "Access-Control-Allow-Origin": "*",
      "X-Chain-Head": String(head.position),
      "X-Chain-Head-Hash": head.hash,
    },
  });
}
