import { reportLink } from "@chain/db";
import { reportSchema } from "@/lib/schemas";
import { allow, error, ipHash, json, readJson, tooMany } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ position: string }> }) {
  const position = Number((await ctx.params).position);
  if (!Number.isInteger(position) || position < 1) return error(400, "bad_position", "Invalid position.");
  if (!(await allow(req, [{ name: "report", windowSeconds: 3600, max: 20 }]))) return tooMany();

  const raw = await readJson(req, 2048);
  const body = reportSchema.safeParse(raw.ok ? raw.data : {});
  const reason = body.success ? body.data.reason : null;
  const r = await reportLink(position, ipHash(req), reason);
  if (!r.found) return error(404, "not_found", `Link #${position} does not exist.`);
  return json({ ok: true, already_reported: r.already, hidden: r.hidden });
}
