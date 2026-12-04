import { isAllowedMime, maxBytesFor, mediaKey, mediaUrl } from "@chain/db";
import { presignSchema, zodMessage } from "@/lib/schemas";
import { allow, error, json, badBody, readJson, requestOrigin, tooMany } from "@/lib/server";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Step 1 of an upload. Send { sha256, mime, size }.
 * If the exact file already exists, returns { exists: true } and nothing needs
 * uploading. Otherwise returns a presigned POST (url + fields) for a throwaway
 * incoming key; then call POST /api/v1/upload/complete.
 */
export async function POST(req: Request) {
  const body = await readJson(req, 2048);
  if (!body.ok) return badBody(body.status);
  const parsed = presignSchema.safeParse(body.data);
  if (!parsed.success) return error(422, "invalid", zodMessage(parsed.error));
  const { sha256, mime, size } = parsed.data;

  if (!isAllowedMime(mime)) return error(415, "bad_mime", `Unsupported type ${mime}.`);
  const max = maxBytesFor(mime);
  if (size > max) return error(413, "too_large", `Max ${Math.round(max / 1024 / 1024)} MB for ${mime}.`);

  if (!(await allow(req, [{ name: "upload", windowSeconds: 600, max: 15 }]))) return tooMany();

  const key = mediaKey(sha256, mime);
  if (await storage().exists(key)) {
    return json({ exists: true, media_sha256: sha256, media_mime: mime, media_url: mediaUrl(sha256, mime) });
  }
  const upload = await storage().presign(mime, max, requestOrigin(req));
  return json({ exists: false, upload });
}
