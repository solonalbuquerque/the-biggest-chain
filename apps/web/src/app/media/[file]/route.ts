import { readFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "@/lib/storage";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webm: "audio/webm",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
};

/** Serves content-addressed media for the local storage driver. */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const file = (await ctx.params).file;
  const m = /^([a-f0-9]{64})\.([a-z0-9]+)$/.exec(file);
  if (!m || !TYPES[m[2]!]) return new Response("not found", { status: 404 });
  try {
    const body = await readFile(path.join(dataDir(), "media", file));
    return new Response(body, {
      headers: {
        "Content-Type": TYPES[m[2]!]!,
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Length": String(body.byteLength),
      },
    });
  } catch {
    return new Response("not found", { status: 404 });
  }
}
