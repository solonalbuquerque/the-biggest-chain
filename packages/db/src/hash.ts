/**
 * Hash chain rules for THE BIGGEST CHAIN.
 *
 * Isomorphic: runs in Node (>=20) and in the browser via WebCrypto, so anyone
 * can recompute every hash from the public export.
 *
 *   content_hash = sha256(JSON ["tbc-content-v1", kind, text, code, code_lang,
 *                               media_sha256, media_mime, author_name,
 *                               author_url, author_kind, agent_model])
 *   hash         = sha256(JSON ["tbc-link-v1", position, prev_hash,
 *                               content_hash, created_at_iso])
 *
 * Missing values are encoded as null. Link #1 uses GENESIS_PREV_HASH.
 * Hidden links keep content_hash/prev_hash/hash public, so the chain can be
 * verified end to end even when some content is not shown.
 */

export const GENESIS_PREV_HASH = "0".repeat(64);

export type LinkKind = "text" | "image" | "code" | "audio";
export type AuthorKind = "human" | "agent";

export interface ContentFields {
  kind: LinkKind;
  text: string | null;
  code: string | null;
  code_lang: string | null;
  media_sha256: string | null;
  media_mime: string | null;
  author_name: string | null;
  author_url: string | null;
  author_kind: AuthorKind;
  agent_model: string | null;
}

export interface LinkHashFields {
  position: number;
  prev_hash: string;
  content_hash: string;
  created_at: string; // ISO 8601, millisecond precision (Date#toISOString)
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return toHex(digest);
}

export function canonicalContent(c: ContentFields): string {
  return JSON.stringify([
    "tbc-content-v1",
    c.kind,
    c.text ?? null,
    c.code ?? null,
    c.code_lang ?? null,
    c.media_sha256 ?? null,
    c.media_mime ?? null,
    c.author_name ?? null,
    c.author_url ?? null,
    c.author_kind,
    c.agent_model ?? null,
  ]);
}

export function canonicalLink(l: LinkHashFields): string {
  return JSON.stringify(["tbc-link-v1", l.position, l.prev_hash, l.content_hash, l.created_at]);
}

export function computeContentHash(c: ContentFields): Promise<string> {
  return sha256Hex(canonicalContent(c));
}

export function computeLinkHash(l: LinkHashFields): Promise<string> {
  return sha256Hex(canonicalLink(l));
}

export function shortHash(h: string): string {
  return `${h.slice(0, 4)}…${h.slice(-4)}`;
}

export interface VerifiableLink extends LinkHashFields {
  hash: string;
  status: "visible" | "hidden";
  content?: ContentFields | null;
}

export interface LinkVerification {
  linkHashOk: boolean;
  contentHashOk: boolean | null; // null when content is hidden
}

export async function verifyLink(l: VerifiableLink): Promise<LinkVerification> {
  const linkHashOk = (await computeLinkHash(l)) === l.hash;
  let contentHashOk: boolean | null = null;
  if (l.status === "visible" && l.content) {
    contentHashOk = (await computeContentHash(l.content)) === l.content_hash;
  }
  return { linkHashOk, contentHashOk };
}
