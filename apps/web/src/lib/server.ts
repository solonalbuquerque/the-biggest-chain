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

/** Origin as seen by the caller (honours reverse-proxy headers). */
export function requestOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!host) return publicUrl();
  const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "0.0.0.0";
}

export function ipHash(req: Request): string {
  const salt = process.env.IP_SALT ?? "dev-salt";
  return createHash("sha256").update(`${salt}:${clientIp(req)}`).digest("hex").slice(0, 32);
}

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
