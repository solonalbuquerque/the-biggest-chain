import { verifyChain } from "@chain/db";
import { json, publicUrl } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const v = await verifyChain();
  return json({
    valid: v.valid,
    checked: v.checked,
    head: v.head.position,
    head_hash: v.head.hash,
    problems: v.problems,
    verified_at: v.verified_at,
    rules: `${publicUrl()}/llms.txt`,
    export: `${publicUrl()}/api/v1/chain/export`,
  });
}
