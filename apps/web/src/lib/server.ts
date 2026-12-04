import "server-only";
import { createHash } from "node:crypto";
import { hit } from "@chain/db";
import type { SiteLinks } from "./site";

/** Project and creator links shown in the header (set via env; empty hides them). */
export function siteLinks(): SiteLinks {
  const v = (x: string | undefined) => (x && x.trim() ? x.trim() : null);
  return {
    github: v(process.env.PROJECT_GITHUB_URL ?? "https://github.com/solonalbuquerque/the-biggest-chain"),
    linkedin: v(process.env.CREATOR_LINKEDIN_URL ?? "https://www.linkedin.com/in/solonalbuquerque/"),
    creator: v(process.env.CREATOR_NAME),
    origin: publicUrl(),
  };
}

export function publicUrl(): string {
  return (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Origin as seen by the caller. In production this is always PUBLIC_URL, so a forged
 * Host / X-Forwarded-Host can never steer URLs we hand out. In dev it follows the
 * request (the dev server may run on any port).
 */
export function requestOrigin(req: Request): string {
  if (process.env.NODE_ENV === "production") return publicUrl();
  const host = req.headers.get("host");
  if (!host) return publicUrl();
  return `${new URL(req.url).protocol}//${host}`;
}

/**
 * Client IP for rate limits and reports.
 * X-Forwarded-For is client-controlled: only the entries appended by OUR reverse proxies
 * can be trusted, so we read it from the right. TRUSTED_PROXY_HOPS = how many proxies sit
 * in front of the app (Traefik/Caddy/nginx = 1, a load balancer + Traefik = 2).
 * Without any proxy, Next.js fills the header with the socket address itself.
 */
export function clientIp(req: Request): string {
  const hops = Math.max(1, Math.floor(Number(process.env.TRUSTED_PROXY_HOPS ?? 1)) || 1);
  const chain = (req.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (chain.length) return chain[Math.max(0, chain.length - hops)]!;
  return "0.0.0.0";
}

export function ipHash(req: Request): string {
  const salt = serverSecret();
  return createHash("sha256").update(`${salt}:${clientIp(req)}`).digest("hex").slice(0, 32);
}

/** IP_SALT doubles as the server secret (IP hashing, local upload signatures). */
export function serverSecret(): string {
  const v = process.env.IP_SALT;
  if (v && v.length >= 16) return v;
  if (process.env.NODE_ENV === "production") throw new Error("IP_SALT must be set (16+ random characters)");
  return "dev-salt";
}

/** Reads a JSON body with a hard size cap (route handlers have no default limit). */
export async function readJson(req: Request, maxBytes = 16_384): Promise<{ ok: true; data: unknown } | { ok: false; status: number }> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return { ok: false, status: 413 };
  if (!req.body) return { ok: false, status: 400 };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413 };
    }
    chunks.push(value);
  }
  try {
    return { ok: true, data: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return { ok: false, status: 400 };
  }
}

export const badBody = (status: number) =>
  status === 413 ? error(413, "too_large", "Body too large.") : error(400, "bad_json", "Body must be JSON.");

export interface Limit {
  name: string;
  windowSeconds: number;
  max: number;
}

/** Returns true if every limit allows the call. */
export async function allow(req: Request, limits: Limit[]): Promise<boolean> {
  if (process.env.RATE_LIMIT_DISABLED === "1") return true;
  const who = ipHash(req);
  for (const l of limits) {
    if (!(await hit(`${l.name}:${who}`, l.windowSeconds, l.max))) return false;
  }
  return true;
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, {
    ...init,
    headers: { "Access-Control-Allow-Origin": "*", ...(init.headers ?? {}) },
  });
}

export function error(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, { status });
}

export const tooMany = () =>
  error(429, "rate_limited", "Too many requests. The chain is patient: try again in a moment.");
