"use client";

import { shortHash } from "@chain/db/hash";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { formatNumber } from "@/lib/client";
import type { SiteLinks } from "@/lib/site";
import { GitHubIcon, LinkedInIcon } from "./SocialIcons";
import { LangToggle } from "./LangToggle";
import { Logo } from "./ChainKnot";

export function Hero({ count, headHash, live, site }: { count: number; headHash: string; live: boolean; site: SiteLinks }) {
  const t = useTranslations("hero");
  const tf = useTranslations("feed");
  const tn = useTranslations("nav");
  const locale = useLocale();
  const prev = useRef(count);
  const [tick, setTick] = useState(0);
  const [verify, setVerify] = useState<
    { state: "idle" } | { state: "running" } | { state: "done"; valid: boolean; checked: number }
  >({ state: "idle" });

  useEffect(() => {
    if (count !== prev.current) {
      prev.current = count;
      setTick((n) => n + 1);
    }
  }, [count]);

  async function runVerify() {
    setVerify({ state: "running" });
    try {
      const r = await fetch("/api/v1/verify").then((res) => res.json());
      setVerify({ state: "done", valid: r.valid, checked: r.checked });
    } catch {
      setVerify({ state: "done", valid: false, checked: 0 });
    }
  }

  return (
    <header className="relative z-10 pt-6 pb-12 text-center sm:pb-16">
      <nav className="mb-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Logo className="h-6 w-10" />
          <span className="hidden font-mono text-[11px] uppercase tracking-[0.25em] text-dim sm:inline">{t("kicker")}</span>
        </div>
        <div className="flex items-center gap-1">
          {site.github && (
            <a
              href={site.github}
              target="_blank"
              rel="noopener noreferrer"
              title={tn("github")}
              aria-label={tn("github")}
              className="rounded-md p-1.5 text-dim transition hover:text-bone"
            >
              <GitHubIcon className="h-[18px] w-[18px]" />
            </a>
          )}
          {site.linkedin && (
            <a
              href={site.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              title={tn("linkedin")}
              aria-label={tn("linkedin")}
              className="rounded-md p-1.5 text-dim transition hover:text-bone"
            >
              <LinkedInIcon className="h-[18px] w-[18px]" />
            </a>
          )}
          <span className="mx-1 h-4 w-px bg-line" />
          <LangToggle />
        </div>
      </nav>

      <h1 className="text-[13vw] leading-[0.85] font-black tracking-[-0.04em] sm:text-8xl md:text-9xl">
        THE BIGGEST
        <br />
        <span className="molten-text">CHAIN</span>
      </h1>

      <div className="mt-10 flex flex-col items-center">
        <div
          key={tick}
          className={`font-mono text-6xl font-bold tabular sm:text-7xl ${tick ? "tick" : ""}`}
          aria-live="polite"
        >
          {formatNumber(count, locale)}
        </div>
        <div className="mt-2 flex items-center gap-2 text-sm uppercase tracking-[0.3em] text-dim">
          {t("connected")}
          {live && (
            <span className="flex items-center gap-1 text-[10px] tracking-widest text-ok">
              <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-ok" />
              {tf("live")}
            </span>
          )}
        </div>
      </div>

      <p className="mt-10 text-3xl font-bold tracking-tight sm:text-4xl">{t("tagline")}</p>
      <p className="mx-auto mt-4 max-w-xl text-base text-bone/70 sm:text-lg">{t("sub")}</p>

      <a
        href="#forge"
        className="mt-8 inline-block rounded-xl bg-molten px-8 py-4 text-lg font-black tracking-tight text-ink transition hover:brightness-110"
      >
        {t("cta")} ↓
      </a>

      {count > 0 && (
        <div className="mt-8 flex flex-col items-center gap-2 font-mono text-[11px] text-dim">
          <span>
            {t("head")} #{formatNumber(count, locale)} · <span className="text-bone/80">{shortHash(headHash)}</span>
          </span>
          {verify.state === "idle" && (
            <button onClick={runVerify} className="underline-offset-4 hover:text-molten hover:underline">
              {t("verify")}
            </button>
          )}
          {verify.state === "running" && <span>{t("verifying")}</span>}
          {verify.state === "done" &&
            (verify.valid ? (
              <span className="text-ok">✓ {t("valid", { count: formatNumber(verify.checked, locale) })}</span>
            ) : (
              <span className="text-bad">✗ {t("invalid")}</span>
            ))}
        </div>
      )}
    </header>
  );
}
