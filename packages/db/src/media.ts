export const IMAGE_MIMES = ["image/webp", "image/png", "image/jpeg", "image/gif"] as const;
export const AUDIO_MIMES = ["audio/webm", "audio/mpeg", "audio/mp4", "audio/ogg"] as const;

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 3 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "audio/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
};

export function isAllowedMime(mime: string): boolean {
  return mime in EXT;
}

export function mediaKindOf(mime: string): "image" | "audio" | null {
  if ((IMAGE_MIMES as readonly string[]).includes(mime)) return "image";
  if ((AUDIO_MIMES as readonly string[]).includes(mime)) return "audio";
  return null;
}

export function maxBytesFor(mime: string): number {
  return mediaKindOf(mime) === "audio" ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
}

/** Content-addressed key: the file name IS its sha256, so it can never be swapped. */
export function mediaKey(sha256: string, mime: string): string {
  const ext = EXT[mime];
  if (!ext) throw new Error(`unsupported mime ${mime}`);
  return `media/${sha256}.${ext}`;
}

export function mediaUrl(sha256: string, mime: string): string {
  const base = (process.env.MEDIA_PUBLIC_BASE ?? "").replace(/\/$/, "");
  return `${base}/${mediaKey(sha256, mime)}`;
}
