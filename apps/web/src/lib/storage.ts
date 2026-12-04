import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { serverSecret } from "./server";

/**
 * Two-step, tamper-proof upload:
 *  1. the client uploads to a throwaway key `incoming/<random>` (presigned POST);
 *  2. the server downloads it, checks the sha256, and writes the final
 *     content-addressed key `media/<sha256>.<ext>` itself. Clients can never
 *     write to `media/`, so a published file cannot be replaced.
 */
export interface PresignedUpload {
  url: string;
  fields: Record<string, string>;
  key: string;
}

export interface Storage {
  presign(mime: string, maxBytes: number, origin: string): Promise<PresignedUpload>;
  readIncoming(key: string): Promise<Uint8Array | null>;
  deleteIncoming(key: string): Promise<void>;
  exists(finalKey: string): Promise<boolean>;
  putFinal(finalKey: string, body: Uint8Array, mime: string): Promise<void>;
}

const INCOMING_RE = /^incoming\/[a-f0-9]{32}$/;
export const isIncomingKey = (k: string) => INCOMING_RE.test(k);
const newIncomingKey = () => `incoming/${randomBytes(16).toString("hex")}`;

// ───────────────────────── DigitalOcean Spaces ─────────────────────────

class SpacesStorage implements Storage {
  private s3: S3Client;
  private bucket: string;

  constructor() {
    const { SPACES_ENDPOINT, SPACES_REGION, SPACES_BUCKET, SPACES_KEY, SPACES_SECRET } = process.env;
    if (!SPACES_ENDPOINT || !SPACES_BUCKET || !SPACES_KEY || !SPACES_SECRET) {
      throw new Error("Spaces storage needs SPACES_ENDPOINT, SPACES_BUCKET, SPACES_KEY and SPACES_SECRET");
    }
    this.bucket = SPACES_BUCKET;
    this.s3 = new S3Client({
      endpoint: SPACES_ENDPOINT,
      region: SPACES_REGION || "us-east-1",
      credentials: { accessKeyId: SPACES_KEY, secretAccessKey: SPACES_SECRET },
    });
  }

  async presign(mime: string, maxBytes: number): Promise<PresignedUpload> {
    const key = newIncomingKey();
    const { url, fields } = await createPresignedPost(this.s3, {
      Bucket: this.bucket,
      Key: key,
      Conditions: [
        ["content-length-range", 1, maxBytes],
        ["eq", "$Content-Type", mime],
      ],
      Fields: { "Content-Type": mime },
      Expires: 600,
    });
    return { url, fields, key };
  }

  async readIncoming(key: string): Promise<Uint8Array | null> {
    try {
      const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return out.Body ? await out.Body.transformToByteArray() : null;
    } catch {
      return null;
    }
  }

  async deleteIncoming(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })).catch(() => {});
  }

  async exists(finalKey: string): Promise<boolean> {
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: finalKey }));
      return true;
    } catch {
      return false;
    }
  }

  async putFinal(finalKey: string, body: Uint8Array, mime: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: finalKey,
        Body: body,
        ContentType: mime,
        ACL: "public-read",
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  }
}

// ───────────────────────── Local disk (dev / self-hosted) ─────────────────────────

function uploadSecret(): string {
  return serverSecret();
}

export function signLocalUpload(key: string, mime: string, maxBytes: number, exp: number): string {
  return createHmac("sha256", uploadSecret()).update(`${key}|${mime}|${maxBytes}|${exp}`).digest("hex");
}

export function checkLocalUpload(f: { key: string; mime: string; max: string; exp: string; sig: string }): boolean {
  if (!isIncomingKey(f.key) || Number(f.exp) < Date.now()) return false;
  const expected = Buffer.from(signLocalUpload(f.key, f.mime, Number(f.max), Number(f.exp)));
  const got = Buffer.from(f.sig);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export function dataDir(): string {
  return path.resolve(process.env.DATA_DIR ?? "./data");
}

class LocalStorage implements Storage {
  private file(key: string) {
    const p = path.resolve(dataDir(), key);
    if (!p.startsWith(dataDir() + path.sep)) throw new Error("bad key");
    return p;
  }

  async presign(mime: string, maxBytes: number, origin: string): Promise<PresignedUpload> {
    const key = newIncomingKey();
    const exp = Date.now() + 600_000;
    return {
      url: `${origin}/api/v1/upload/local`,
      key,
      fields: { key, mime, max: String(maxBytes), exp: String(exp), sig: signLocalUpload(key, mime, maxBytes, exp) },
    };
  }

  async writeIncoming(key: string, body: Uint8Array) {
    const p = this.file(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async readIncoming(key: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(this.file(key)));
    } catch {
      return null;
    }
  }

  async deleteIncoming(key: string): Promise<void> {
    await rm(this.file(key), { force: true });
  }

  async exists(finalKey: string): Promise<boolean> {
    try {
      await stat(this.file(finalKey));
      return true;
    } catch {
      return false;
    }
  }

  async putFinal(finalKey: string, body: Uint8Array): Promise<void> {
    const p = this.file(finalKey);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, body, { flag: "wx" }).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "EEXIST") throw err; // same sha256 = same bytes, keep the original
    });
  }
}

const g = globalThis as unknown as { __chainStorage?: Storage };

export function storage(): Storage {
  if (!g.__chainStorage) {
    g.__chainStorage = process.env.STORAGE_DRIVER === "spaces" ? new SpacesStorage() : new LocalStorage();
  }
  return g.__chainStorage;
}

export function localStorageDriver(): LocalStorage | null {
  const s = storage();
  return s instanceof LocalStorage ? s : null;
}
