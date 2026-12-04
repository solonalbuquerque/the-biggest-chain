"use client";

import { shortHash, verifyLink, type ContentFields } from "@chain/db/hash";
import type { PublicLink } from "@chain/db/types";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { formatNumber, relativeTime } from "@/lib/client";

const REPORTS_TO_HIDE = 3;

function contentOf(l: PublicLink): ContentFields | null {
  if (l.status === "hidden" || !l.kind || !l.author_kind) return null;
  return {
    kind: l.kind,
    text: l.text,
    code: l.code,
    code_lang: l.code_lang,
    media_sha256: l.media_sha256,
    media_mime: l.media_mime,
    author_name: l.author_name,
    author_url: l.author_url,
    author_kind: l.author_kind,
    agent_model: l.agent_model,
  };
}

export function LinkCard({
  link,
  olderHash,
  fresh = false,
  highlight = false,
  compact = false,
  anchor = true,
}: {
  link: PublicLink;
  /** hash of link #position-1 if loaded, to check the chaining too */
  olderHash?: string | null;
  fresh?: boolean;
  highlight?: boolean;
  compact?: boolean;
  /** only the feed copy carries the #link-N anchor */
  anchor?: boolean;
}) {
  const t = useTranslations("link");
  const tt = useTranslations("time");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [verdict, setVerdict] = useState<"ok" | "okHidden" | "bad" | null>(null);
  const [reported, setReported] = useState(false);
  const [copied, setCopied] = useState(false);
  const [, force] = useState(0);

  useEffect(() => {
    setReported(localStorage.getItem(`tbc:reported:${link.position}`) === "1");
    const id = setInterval(() => force((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, [link.position]);

  const hidden = link.status === "hidden";

  async function verify() {
    const v = await verifyLink({ ...link, content: contentOf(link) });
    const chained = olderHash == null || olderHash === link.prev_hash;
    if (!v.linkHashOk || v.contentHashOk === false || !chained) setVerdict("bad");
    else setVerdict(v.contentHashOk === null ? "okHidden" : "ok");
  }

  async function report() {
    if (!confirm(t("reportConfirm", { count: REPORTS_TO_HIDE }))) return;
    const res = await fetch(`/api/v1/links/${link.position}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (res.ok) {
      localStorage.setItem(`tbc:reported:${link.position}`, "1");
      setReported(true);
    }
  }

  async function copyPermalink() {
    const prefix = locale === "en" ? "" : `/${locale}`;
    await navigator.clipboard.writeText(`${location.origin}${prefix}/l/${link.position}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <article
      id={anchor && !compact ? `link-${link.position}` : undefined}
      className={`relative z-10 w-full rounded-2xl border bg-ink-2/95 backdrop-blur ${
        highlight ? "border-molten shadow-[0_0_40px_-10px_rgba(255,176,32,0.6)]" : "border-line"
      } ${fresh ? "forge-in" : ""}`}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line/70 px-5 py-3 text-sm">
        <a href={`#link-${link.position}`} className="molten-text font-mono text-lg font-bold tabular">
          #{formatNumber(link.position, locale)}
        </a>
        {!hidden && (
          <>
            <span className="text-bone">
              {link.author_url ? (
                <a href={link.author_url} target="_blank" rel="noopener noreferrer nofollow ugc" className="hover:underline">
                  {link.author_name || t("anonymous")} ↗
                </a>
              ) : (
                link.author_name || <span className="text-dim">{t("anonymous")}</span>
              )}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
                link.author_kind === "agent" ? "bg-molten/15 text-molten" : "bg-bone/10 text-dim"
              }`}
            >
              {link.author_kind === "agent" ? `${t("agent")}${link.agent_model ? ` · ${link.agent_model}` : ""}` : t("human")}
            </span>
          </>
        )}
        {link.handed_from && (
          <a href={`#link-${link.handed_from}`} className="font-mono text-xs text-dim hover:text-molten">
            ⛓ {t("handedFrom", { position: formatNumber(link.handed_from, locale) })}
          </a>
        )}
        <time dateTime={link.created_at} className="ml-auto font-mono text-xs text-dim" suppressHydrationWarning>
          {relativeTime(link.created_at, locale, tt("now"))}
        </time>
      </header>

      <div className={compact ? "px-5 py-4" : "px-5 py-5"}>
        {hidden ? (
          <p className="text-sm italic text-dim">{t("hidden")}</p>
        ) : (
          <LinkBody link={link} compact={compact} />
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-3 border-t border-line/70 px-5 py-2.5 font-mono text-[11px] text-dim">
        <button onClick={() => setOpen((o) => !o)} className="hover:text-bone" aria-expanded={open}>
          {t("proof")} · {shortHash(link.hash)} {open ? "▴" : "▾"}
        </button>
        <span className="ml-auto flex items-center gap-3">
          <button onClick={copyPermalink} className="hover:text-bone">
            {copied ? "✓" : t("permalink")}
          </button>
          {!hidden && (
            <button onClick={report} disabled={reported} className="hover:text-bad disabled:opacity-50">
              {reported ? t("reported") : t("report")}
            </button>
          )}
        </span>
      </footer>

      {open && (
        <div className="space-y-1.5 border-t border-line/70 bg-ink/60 px-5 py-4 font-mono text-[11px] leading-relaxed break-all text-dim">
          <ProofRow label={t("hash")} value={link.hash} strong />
          <ProofRow label={t("prevHash")} value={link.prev_hash} />
          <ProofRow label={t("contentHash")} value={link.content_hash} />
          <ProofRow label={t("createdAt")} value={link.created_at} />
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={verify}
              className="rounded-md border border-line px-3 py-1.5 text-bone transition hover:border-molten hover:text-molten"
            >
              {t("verify")}
            </button>
            {verdict === "ok" && <span className="text-ok">✓ {t("verified")}</span>}
            {verdict === "okHidden" && <span className="text-ok">✓ {t("verifiedHidden")}</span>}
            {verdict === "bad" && <span className="text-bad">✗ {t("mismatch")}</span>}
          </div>
        </div>
      )}
    </article>
  );
}

function ProofRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="grid grid-cols-[96px_1fr] sm:grid-cols-[150px_1fr] gap-2">
      <span className="uppercase tracking-wider">{label}</span>
      <span className={strong ? "text-bone" : ""}>{value}</span>
    </div>
  );
}

function LinkBody({ link, compact }: { link: PublicLink; compact: boolean }) {
  const caption = link.kind !== "text" && link.text ? (
    <p className="mt-3 text-[15px] leading-relaxed whitespace-pre-wrap text-bone/90">{link.text}</p>
  ) : null;

  switch (link.kind) {
    case "text":
      return (
        <p
          className={`${
            compact ? "line-clamp-4 text-lg" : "text-xl sm:text-2xl"
          } leading-snug font-medium tracking-tight whitespace-pre-wrap break-words`}
        >
          {link.text}
        </p>
      );
    case "image":
      return (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={link.media_url ?? ""}
            alt={link.text ?? `Link #${link.position}`}
            loading="lazy"
            width={link.media_meta?.width}
            height={link.media_meta?.height}
            className={`mx-auto h-auto max-w-full rounded-lg ${compact ? "max-h-56" : "max-h-[70vh]"} object-contain`}
          />
          {caption}
        </>
      );
    case "audio":
      return (
        <>
          <audio controls preload="none" src={link.media_url ?? undefined} className="w-full" />
          {caption}
        </>
      );
    case "code":
      return (
        <>
          {link.code_lang && (
            <div className="mb-2 font-mono text-[10px] uppercase tracking-widest text-molten">{link.code_lang}</div>
          )}
          <pre
            className={`overflow-x-auto rounded-lg border border-line bg-ink p-4 font-mono text-[13px] leading-relaxed text-bone/90 ${
              compact ? "max-h-48" : "max-h-[60vh]"
            }`}
          >
            <code>{link.code}</code>
          </pre>
          {caption}
        </>
      );
    default:
      return null;
  }
}
