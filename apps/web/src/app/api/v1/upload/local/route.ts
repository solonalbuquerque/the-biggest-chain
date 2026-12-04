import { error, json } from "@/lib/server";
import { checkLocalUpload, localStorageDriver } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Presigned-POST target for the local storage driver (same contract as S3). */
export async function POST(req: Request) {
  const local = localStorageDriver();
  if (!local) return error(404, "not_found", "Local storage is disabled.");

  const form = await req.formData().catch(() => null);
  if (!form) return error(400, "bad_form", "Expected multipart/form-data.");
  const f = {
    key: String(form.get("key") ?? ""),
    mime: String(form.get("mime") ?? ""),
    max: String(form.get("max") ?? ""),
    exp: String(form.get("exp") ?? ""),
    sig: String(form.get("sig") ?? ""),
  };
  if (!checkLocalUpload(f)) return error(403, "bad_signature", "Upload token invalid or expired.");

  const file = form.get("file");
  if (!(file instanceof Blob)) return error(400, "no_file", "Missing file.");
  if (file.size < 1 || file.size > Number(f.max)) return error(413, "too_large", "File too large.");
  if (file.type && file.type !== f.mime) return error(415, "bad_mime", "Content type does not match.");

  await local.writeIncoming(f.key, new Uint8Array(await file.arrayBuffer()));
  return json({ ok: true }, { status: 201 });
}
