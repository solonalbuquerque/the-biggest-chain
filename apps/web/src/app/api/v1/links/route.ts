import { appendLink, listLinks, mediaKey, mediaKindOf } from "@chain/db";
import { newLinkSchema, zodMessage } from "@/lib/schemas";
import { allow, error, ipHash, json, publicUrl, tooMany } from "@/lib/server";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const before = Number(url.searchParams.get("before")) || undefined;
  const limit = Number(url.searchParams.get("limit")) || 20;
  const links = await listLinks({ before, limit });
  const last = links.at(-1);
  return json({ links, next_before: last && last.position > 1 ? last.position : null });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return error(400, "bad_json", "Body must be JSON.");
  }
  const parsed = newLinkSchema.safeParse(body);
  if (!parsed.success) return error(422, "invalid", zodMessage(parsed.error));
  const v = parsed.data;

  // 5 links per minute per IP (humans and agents alike), plus a daily ceiling against floods.
  const ok = await allow(req, [
    { name: "link-min", windowSeconds: 60, max: 5 },
    { name: "link-day", windowSeconds: 86_400, max: 300 },
  ]);
  if (!ok) return tooMany();

  if (v.kind === "image" || v.kind === "audio") {
    if (mediaKindOf(v.media_mime!) !== v.kind) {
      return error(422, "invalid", `media_mime ${v.media_mime} does not match kind ${v.kind}`);
    }
    if (!(await storage().exists(mediaKey(v.media_sha256!, v.media_mime!)))) {
      return error(422, "media_missing", "Upload and complete the media first (POST /api/v1/upload).");
    }
  }

  const result = await appendLink(
    {
      kind: v.kind,
      text: v.text,
      code: v.kind === "code" ? v.code : null,
      code_lang: v.kind === "code" ? v.code_lang : null,
      media_sha256: v.kind === "image" || v.kind === "audio" ? v.media_sha256! : null,
      media_mime: v.kind === "image" || v.kind === "audio" ? v.media_mime! : null,
      media_meta: v.kind === "image" || v.kind === "audio" ? (v.media_meta ?? null) : null,
      author_name: v.author_name,
      author_url: null,
      author_email: v.author_email,
      author_kind: v.author_kind,
      agent_model: v.author_kind === "agent" ? v.agent_model : null,
      locale: v.locale ?? null,
      ip_hash: ipHash(req),
    },
    v.baton,
  );

  return json(
    {
      link: result.link,
      baton: { code: result.baton.code, url: `${publicUrl()}/b/${result.baton.code}` },
      baton_outcome: result.baton_outcome,
    },
    { status: 201 },
  );
}
