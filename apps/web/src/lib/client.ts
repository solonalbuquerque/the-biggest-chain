"use client";

import { sha256Hex } from "@chain/db/hash";
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, isAllowedMime } from "@chain/db/media";

export class UploadError extends Error {
  constructor(public code: "tooLarge" | "type" | "generic", message?: string) {
    super(message ?? code);
  }
}

export interface PreparedMedia {
  blob: Blob;
  mime: string;
  sha256: string;
  meta: { width?: number; height?: number; duration?: number };
  previewUrl: string;
}

const baseMime = (t: string) => t.split(";")[0]!.trim().toLowerCase();

async function hashBlob(blob: Blob): Promise<string> {
  return sha256Hex(new Uint8Array(await blob.arrayBuffer()));
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new UploadError("type"));
    img.src = URL.createObjectURL(file);
  });
}

/** Resizes to max 1600px and re-encodes as WEBP (GIFs are kept to preserve animation). */
export async function prepareImage(file: File): Promise<PreparedMedia> {
  const mime = baseMime(file.type);
  if (!mime.startsWith("image/") || !isAllowedMime(mime)) throw new UploadError("type");
  const img = await loadImage(file);
  const { naturalWidth: w0, naturalHeight: h0 } = img;

  if (mime === "image/gif") {
    if (file.size > MAX_IMAGE_BYTES) throw new UploadError("tooLarge");
    return { blob: file, mime, sha256: await hashBlob(file), meta: { width: w0, height: h0 }, previewUrl: img.src };
  }

  let maxSide = 1600;
  let quality = 0.86;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, maxSide / Math.max(w0, h0));
    const w = Math.round(w0 * scale);
    const h = Math.round(h0 * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", quality));
    if (blob && blob.type === "image/webp" && blob.size <= MAX_IMAGE_BYTES) {
      return {
        blob,
        mime: "image/webp",
        sha256: await hashBlob(blob),
        meta: { width: w, height: h },
        previewUrl: URL.createObjectURL(blob),
      };
    }
    maxSide = Math.round(maxSide * 0.8);
    quality -= 0.08;
  }
  throw new UploadError("tooLarge");
}

export async function prepareAudio(blob: Blob, duration?: number): Promise<PreparedMedia> {
  const mime = baseMime(blob.type || "audio/webm");
  if (!mime.startsWith("audio/") || !isAllowedMime(mime)) throw new UploadError("type");
  if (blob.size > MAX_AUDIO_BYTES) throw new UploadError("tooLarge");
  const clean = new Blob([blob], { type: mime });
  const meta = duration ? { duration: Math.round(duration * 10) / 10 } : {};
  return { blob: clean, mime, sha256: await hashBlob(clean), meta, previewUrl: URL.createObjectURL(clean) };
}

/** presign → upload (if needed) → server-side sha256 check. Returns the final media identity. */
export async function uploadMedia(m: PreparedMedia): Promise<{ media_sha256: string; media_mime: string }> {
  const pre = await fetch("/api/v1/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sha256: m.sha256, mime: m.mime, size: m.blob.size }),
  });
  const preBody = await pre.json();
  if (!pre.ok) {
    if (pre.status === 413) throw new UploadError("tooLarge");
    if (pre.status === 415) throw new UploadError("type");
    throw new UploadError("generic", preBody?.error?.message);
  }
  if (preBody.exists) return { media_sha256: m.sha256, media_mime: m.mime };

  const { url, fields, key } = preBody.upload as { url: string; fields: Record<string, string>; key: string };
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("file", m.blob);
  const up = await fetch(url, { method: "POST", body: form });
  if (!up.ok) throw new UploadError("generic", `upload failed (${up.status})`);

  const done = await fetch("/api/v1/upload/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, sha256: m.sha256, mime: m.mime }),
  });
  const doneBody = await done.json();
  if (!done.ok) throw new UploadError("generic", doneBody?.error?.message);
  return { media_sha256: doneBody.media_sha256, media_mime: doneBody.media_mime };
}

export function relativeTime(iso: string, locale: string, nowLabel: string): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return nowLabel;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["minute", 60],
    ["hour", 3600],
    ["day", 86400],
    ["month", 2592000],
    ["year", 31536000],
  ];
  let chosen: [Intl.RelativeTimeFormatUnit, number] = units[0]!;
  for (const u of units) if (abs >= u[1]) chosen = u;
  return rtf.format(Math.round(diff / chosen[1]), chosen[0]);
}

export function formatNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(locale === "pt" ? "pt-BR" : "en-US").format(n);
}

export function batonUrl(code: string, locale: string): string {
  const prefix = locale === "en" ? "" : `/${locale}`;
  return `${window.location.origin}${prefix}/b/${code}`;
}
