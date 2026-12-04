import { getHead, getLink } from "@chain/db";
import { json } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const head = await getHead();
  const link = head.position > 0 ? await getLink(head.position) : null;
  return json({
    count: head.position,
    head_hash: head.hash,
    next_position: head.position + 1,
    link,
  });
}
