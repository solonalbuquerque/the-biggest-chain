import { getBaton } from "@chain/db";
import { error, json, publicUrl } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ code: string }> }) {
  const code = (await ctx.params).code;
  if (!/^[A-Za-z0-9]{4,32}$/.test(code)) return error(400, "bad_code", "Invalid baton code.");
  const baton = await getBaton(code);
  if (!baton) return error(404, "not_found", "This baton does not exist.");
  return json({ ...baton, url: `${publicUrl()}/b/${baton.code}` });
}
