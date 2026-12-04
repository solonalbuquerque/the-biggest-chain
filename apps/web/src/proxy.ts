import createMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);

/** Origins (scheme://host) that serve media and accept browser uploads. */
function mediaOrigins(): string[] {
  const out = new Set<string>();
  const add = (u: string | undefined, wildcard = false) => {
    if (!u) return;
    try {
      const { protocol, host } = new URL(u);
      out.add(`${protocol}//${host}`);
      if (wildcard) out.add(`${protocol}//*.${host}`); // virtual-hosted bucket URLs
    } catch {
      /* ignore malformed env */
    }
  };
  add(process.env.MEDIA_PUBLIC_BASE);
  add(process.env.SPACES_CDN_URL);
  add(process.env.SPACES_ENDPOINT, true);
  return [...out];
}

function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  const media = mediaOrigins().join(" ");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'", // React style attributes (meters, progress)
    `img-src 'self' data: blob: ${media}`,
    `media-src 'self' blob: ${media}`,
    `connect-src 'self' ${media}${dev ? " ws: wss:" : ""}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/**
 * Locale routing (next-intl) + a strict, per-request nonce CSP.
 * Next.js reads the CSP from the *request* headers to put the nonce on its own scripts,
 * so the CSP is forwarded with the same override mechanism NextResponse.next({ request }) uses.
 */
export default function proxy(request: NextRequest) {
  const response = intl(request);
  if (response.status >= 300 && response.status < 400) return response; // locale redirect

  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(nonce);

  const forwarded: Record<string, string> = { "content-security-policy": csp, "x-nonce": nonce };
  const existing = response.headers.get("x-middleware-override-headers");
  const keys = existing
    ? existing.split(",").filter(Boolean)
    : [...request.headers.keys()].map((k) => {
        response.headers.set(`x-middleware-request-${k}`, request.headers.get(k)!);
        return k;
      });
  for (const [k, v] of Object.entries(forwarded)) {
    response.headers.set(`x-middleware-request-${k}`, v);
    if (!keys.includes(k)) keys.push(k);
  }
  response.headers.set("x-middleware-override-headers", keys.join(","));
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Everything except API, media, llms.txt, Next internals and files with an extension.
  matcher: "/((?!api|media|llms\\.txt|_next|_vercel|.*\\..*).*)",
};
