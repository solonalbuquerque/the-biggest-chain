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

export const MAX_IMAGE_SIDE = 1080;

/**
 * Reads width/height from the file header and checks the magic bytes match
 * the declared mime. Returns null when the bytes are not that image type.
 */
export function imageSize(b: Uint8Array, mime: string): { width: number; height: number } | null {
  const u16be = (o: number) => (b[o]! << 8) | b[o + 1]!;
  const u16le = (o: number) => b[o]! | (b[o + 1]! << 8);
  const u24le = (o: number) => b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16);
  const u32be = (o: number) => ((b[o]! << 24) >>> 0) + (b[o + 1]! << 16) + (b[o + 2]! << 8) + b[o + 3]!;
  const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length < 30) return null;

  switch (mime) {
    case "image/png":
      if (u32be(0) !== 0x89504e47 || ascii(12, 4) !== "IHDR") return null;
      return { width: u32be(16), height: u32be(20) };
    case "image/gif":
      if (ascii(0, 3) !== "GIF") return null;
      return { width: u16le(6), height: u16le(8) };
    case "image/webp": {
      if (ascii(0, 4) !== "RIFF" || ascii(8, 4) !== "WEBP") return null;
      const chunk = ascii(12, 4);
      if (chunk === "VP8 ") return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
      if (chunk === "VP8L") {
        const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      }
      if (chunk === "VP8X") return { width: u24le(24) + 1, height: u24le(27) + 1 };
      return null;
    }
    case "image/jpeg": {
      if (b[0] !== 0xff || b[1] !== 0xd8) return null;
      let o = 2;
      while (o + 9 < b.length) {
        if (b[o] !== 0xff) return null;
        const marker = b[o + 1]!;
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          o += 2;
          continue;
        }
        const len = u16be(o + 2);
        // SOF0..SOF15 except DHT (C4), JPG (C8), DAC (CC)
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { width: u16be(o + 7), height: u16be(o + 5) };
        }
        o += 2 + len;
      }
      return null;
    }
    default:
      return null;
  }
}
