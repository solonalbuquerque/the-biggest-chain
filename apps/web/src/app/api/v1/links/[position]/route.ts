import { getLink } from "@chain/db";
import { error, json } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ position: string }> }) {
  const position = Number((await ctx.params).position);
  if (!Number.isInteger(position) || position < 1) return error(400, "bad_position", "Invalid position.");
  const link = await getLink(position);
  if (!link) return error(404, "not_found", `Link #${position} does not exist yet.`);
  return json({ link });
}
