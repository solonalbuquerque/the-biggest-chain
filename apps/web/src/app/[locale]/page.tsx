import { setRequestLocale } from "next-intl/server";
import { ChainApp } from "@/components/ChainApp";
import { SiteFooter } from "@/components/SiteFooter";
import { loadInitial } from "@/lib/initial";
import { siteLinks } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const data = await loadInitial();
  return (
    <main className="mx-auto max-w-2xl px-4 sm:px-6">
      <ChainApp {...data} site={siteLinks()} />
      <SiteFooter site={siteLinks()} />
    </main>
  );
}
