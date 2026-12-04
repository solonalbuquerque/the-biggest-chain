import { MAX_IMAGE_SIDE, imageSize, isAllowedMime, maxBytesFor, mediaKey, mediaKindOf, mediaUrl, sha256Hex } from "@chain/db";
import { completeSchema, zodMessage } from "@/lib/schemas";
import { allow, error, json, badBody, readJson, tooMany } from "@/lib/server";
import { isIncomingKey, storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Step 2 of an upload: the server reads the uploaded bytes, recomputes the
 * sha256 and only then writes the immutable `media/<sha256>.<ext>` object.
 */
export async function POST(req: Request) {
  // Re-hashing an upload costs I/O: same budget as presigning.
  if (!(await allow(req, [{ name: "upload-complete", windowSeconds: 600, max: 20 }]))) return tooMany();
  const input = await readJson(req, 2048);
  if (!input.ok) return badBody(input.status);
  const parsed = completeSchema.safeParse(input.data);
  if (!parsed.success) return error(422, "invalid", zodMessage(parsed.error));
  const { key, sha256, mime } = parsed.data;
  if (!isIncomingKey(key)) return error(400, "bad_key", "Unknown upload key.");
  if (!isAllowedMime(mime)) return error(415, "bad_mime", `Unsupported type ${mime}.`);

  const s = storage();
  const finalKey = mediaKey(sha256, mime);
  const body = await s.readIncoming(key);
  if (!body) {
    if (await s.exists(finalKey)) return json({ media_sha256: sha256, media_mime: mime, media_url: mediaUrl(sha256, mime) });
    return error(404, "upload_missing", "Upload not found (expired?). Start again.");
  }

  try {
    if (body.byteLength > maxBytesFor(mime)) return error(413, "too_large", "File too large.");
    const actual = await sha256Hex(body);
    if (actual !== sha256) {
      return error(422, "hash_mismatch", "The uploaded file does not match the declared sha256.");
    }
    if (mediaKindOf(mime) === "image") {
      const size = imageSize(body, mime);
      if (!size) return error(422, "bad_image", `The file is not a valid ${mime}.`);
      if (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE) {
        return error(
          422,
          "image_too_big",
          `Max ${MAX_IMAGE_SIDE}×${MAX_IMAGE_SIDE} px (got ${size.width}×${size.height}). Crop or resize first.`,
        );
      }
    }
    if (!(await s.exists(finalKey))) await s.putFinal(finalKey, body, mime);
    return json({ media_sha256: sha256, media_mime: mime, media_url: mediaUrl(sha256, mime) });
  } finally {
    await s.deleteIncoming(key);
  }
}
