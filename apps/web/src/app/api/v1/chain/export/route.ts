import { exportRange, getHead } from "@chain/db";
import { allow, publicUrl, tooMany } from "@/lib/server";

export const dynamic = "force-dynamic";

const PAGE_MAX = 100;

/**
 * JSONL, oldest first, paginated: ?offset=0&limit=100 (max 100).
 * offset 0 = link #1. Every line can be re-hashed with the public rules.
 * The next page is announced in the `Link: <…>; rel="next"` and `X-Next-Offset` headers.
 */
export async function GET(req: Request) {
  if (!(await allow(req, [{ name: "export", windowSeconds: 60, max: 120 }]))) return tooMany();
  const url = new URL(req.url);
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0));
  const limit = Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(url.searchParams.get("limit")) || PAGE_MAX)));
  const head = await getHead();

  const from = offset + 1;
  const to = Math.min(head.position, offset + limit);
  const lines = to >= from ? await exportRange(from, to) : [];
  const nextOffset = to < head.position ? to : null;

  const headers: Record<string, string> = {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Content-Disposition": `inline; filename="the-biggest-chain-${from}-${Math.max(from - 1, to)}.jsonl"`,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": "Link, X-Next-Offset, X-Chain-Head, X-Chain-Head-Hash",
    "X-Chain-Head": String(head.position),
    "X-Chain-Head-Hash": head.hash,
  };
  if (nextOffset !== null) {
    headers["X-Next-Offset"] = String(nextOffset);
    headers.Link = `<${publicUrl()}/api/v1/chain/export?offset=${nextOffset}&limit=${limit}>; rel="next"`;
  }

  const body = lines.length ? lines.map((l) => JSON.stringify(l)).join("\n") + "\n" : "";
  return new Response(body, { headers });
}
