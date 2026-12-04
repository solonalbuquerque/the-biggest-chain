"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { batonUrl, formatNumber } from "@/lib/client";
import type { ForgedResult } from "./Composer";
import { Logo } from "./ChainKnot";

export function ForgedPanel({
  result,
  handedFrom,
  onClose,
}: {
  result: ForgedResult;
  handedFrom: number | null;
  onClose: () => void;
}) {
  const t = useTranslations("forged");
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  const url = batonUrl(result.baton.code, locale);
  const position = formatNumber(result.link.position, locale);
  const shareText = t("shareText", { position });

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function nativeShare() {
    if (navigator.share) {
      await navigator.share({ title: "THE BIGGEST CHAIN", text: shareText, url }).catch(() => {});
    } else copy();
  }

  const enc = encodeURIComponent;
  const targets = [
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { name: "X", href: `https://x.com/intent/post?text=${enc(shareText)}&url=${enc(url)}` },
    { name: "WhatsApp", href: `https://wa.me/?text=${enc(`${shareText} ${url}`)}` },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/85 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
    >
      <div className="forge-in w-full max-w-lg rounded-3xl border border-molten/50 bg-ink-2 p-7 text-center shadow-[0_0_120px_-20px_rgba(255,176,32,0.6)] sm:p-9">
        <Logo className="mx-auto mb-5 h-10 w-16" />
        <h2 className="molten-text text-4xl font-black tracking-tight sm:text-5xl">{t("title", { position })}</h2>
        <p className="mx-auto mt-4 max-w-sm text-bone/80">{t("body")}</p>
        {result.baton_outcome === "consumed" && handedFrom && (
          <p className="mt-2 font-mono text-xs text-molten">
            ⛓ {t("batonConsumed", { position: formatNumber(handedFrom, locale) })}
          </p>
        )}
        {result.baton_outcome === "already_used" && <p className="mt-2 text-xs text-dim">{t("batonUsed")}</p>}

        <div className="mt-6 flex items-stretch overflow-hidden rounded-xl border border-line bg-ink">
          <code className="flex-1 truncate px-4 py-3 text-left font-mono text-sm text-bone">{url}</code>
          <button onClick={copy} className="bg-bone px-4 text-sm font-bold text-ink transition hover:bg-molten">
            {copied ? t("copied") : t("copy")}
          </button>
        </div>
        <p className="mt-2 text-xs text-dim">{t("batonNote")}</p>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {targets.map((s) => (
            <a
              key={s.name}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-line px-3 py-2.5 text-sm font-semibold transition hover:border-molten hover:text-molten"
            >
              {s.name}
            </a>
          ))}
          <button
            onClick={nativeShare}
            className="rounded-lg border border-line px-3 py-2.5 text-sm font-semibold transition hover:border-molten hover:text-molten"
          >
            {t("share")}
          </button>
        </div>

        <button onClick={onClose} className="mt-6 text-sm text-dim underline-offset-4 hover:text-bone hover:underline">
          {t("close")}
        </button>
      </div>
    </div>
  );
}
