"use client";

import type { PublicLink } from "@chain/db/types";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { formatNumber } from "@/lib/client";
import { LinkCard } from "./LinkCard";

export interface BatonInfo {
  code: string;
  origin: PublicLink | null; // null = invalid code
  used: boolean;
  used_by_position: number | null;
}

export function BatonBanner({
  baton,
  headPosition,
  onDismiss,
}: {
  baton: BatonInfo;
  headPosition: number;
  onDismiss: () => void;
}) {
  const t = useTranslations("baton");
  const locale = useLocale();
  const distance = baton.origin ? Math.max(0, headPosition - baton.origin.position) : 0;
  const prev = useRef(distance);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    if (distance !== prev.current) {
      prev.current = distance;
      setBump((b) => b + 1);
    }
  }, [distance]);

  if (!baton.origin) {
    return (
      <Shell onDismiss={onDismiss} dismiss={t("dismiss")}>
        <p className="text-lg text-bone">{t("invalid")}</p>
        <Cta label={t("cta")} />
      </Shell>
    );
  }

  if (baton.used) {
    return (
      <Shell onDismiss={onDismiss} dismiss={t("dismiss")}>
        <p className="text-lg text-bone">
          {t("used", { position: formatNumber(baton.used_by_position ?? 0, locale) })}
        </p>
        <p className="mt-1 text-dim">{t("usedCta")}</p>
        <Cta label={t("cta")} />
      </Shell>
    );
  }

  return (
    <Shell onDismiss={onDismiss} dismiss={t("dismiss")} hot>
      <p className="font-mono text-xs uppercase tracking-[0.25em] text-molten">⛓ {baton.code}</p>
      <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{t("received")}</h2>
      <p className="mt-2 text-dim">{t("handedAt", { position: formatNumber(baton.origin.position, locale) })}</p>
      <div className="my-5 text-left">
        <LinkCard link={baton.origin} compact />
      </div>
      <div className="flex flex-col items-center">
        <div key={bump} className={`molten-text font-mono text-7xl font-black tabular sm:text-8xl ${bump ? "tick" : ""}`}>
          +{formatNumber(distance, locale)}
        </div>
        <p className="mt-1 text-lg text-bone">{t("ahead", { distance })}</p>
        <p className="mt-1 text-sm font-semibold uppercase tracking-widest text-molten">{t("urgency")}</p>
      </div>
      <Cta label={t("cta")} />
    </Shell>
  );
}

function Shell({
  children,
  onDismiss,
  dismiss,
  hot = false,
}: {
  children: React.ReactNode;
  onDismiss: () => void;
  dismiss: string;
  hot?: boolean;
}) {
  return (
    <section
      className={`forge-in relative z-10 mb-10 rounded-3xl border p-6 text-center sm:p-8 ${
        hot ? "border-molten/60 bg-gradient-to-b from-molten/10 to-ink-2" : "border-line bg-ink-2"
      }`}
    >
      <button onClick={onDismiss} className="absolute top-4 right-4 text-dim hover:text-bone" aria-label={dismiss}>
        ✕
      </button>
      {children}
    </section>
  );
}

function Cta({ label }: { label: string }) {
  return (
    <a
      href="#forge"
      className="mt-6 inline-block rounded-xl bg-molten px-8 py-3.5 text-lg font-black tracking-tight text-ink transition hover:brightness-110"
    >
      {label} ↓
    </a>
  );
}
