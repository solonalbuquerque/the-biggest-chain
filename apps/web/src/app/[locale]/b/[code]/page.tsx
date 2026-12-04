import type { Metadata } from "next";
import { getBaton } from "@chain/db";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChainApp } from "@/components/ChainApp";
import { SiteFooter } from "@/components/SiteFooter";
import { loadInitial } from "@/lib/initial";
import { siteLinks } from "@/lib/server";

export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; code: string }>;

const validCode = (c: string) => /^[A-Za-z0-9]{4,32}$/.test(c);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    title: t("batonTitle"),
    openGraph: { title: t("batonTitle"), description: t("description") },
    robots: { index: false },
  };
}

export default async function BatonPage({ params }: { params: Params }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const [data, baton] = await Promise.all([
    loadInitial(),
    validCode(code) ? getBaton(code, { countOpen: true }) : Promise.resolve(null),
  ]);
  const info = baton
    ? { code: baton.code, origin: baton.origin, used: baton.used, used_by_position: baton.used_by_position }
    : { code: code.toUpperCase(), origin: null, used: false, used_by_position: null };

  return (
    <main className="mx-auto max-w-2xl px-4 sm:px-6">
      <ChainApp {...data} site={siteLinks()} baton={info} />
      <SiteFooter site={siteLinks()} />
    </main>
  );
}
