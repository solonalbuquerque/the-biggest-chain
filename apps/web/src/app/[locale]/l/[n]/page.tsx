import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLink } from "@chain/db";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChainApp } from "@/components/ChainApp";
import { SiteFooter } from "@/components/SiteFooter";
import { loadInitial } from "@/lib/initial";
import { siteLinks } from "@/lib/server";

export const dynamic = "force-dynamic";

type Params = Promise<{ locale: string; n: string }>;

function parse(n: string): number | null {
  const v = Number(n);
  return Number.isInteger(v) && v > 0 ? v : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, n } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const position = parse(n);
  const link = position ? await getLink(position) : null;
  const title = t("linkTitle", { position: position ?? n });
  const description =
    link?.status === "visible" && link.text ? link.text.slice(0, 180) : t("description");
  return { title, description, openGraph: { title, description } };
}

export default async function LinkPage({ params }: { params: Params }) {
  const { locale, n } = await params;
  setRequestLocale(locale);
  const position = parse(n);
  if (!position) notFound();
  const [data, link] = await Promise.all([loadInitial(), getLink(position)]);
  if (!link) notFound();

  return (
    <main className="mx-auto max-w-2xl px-4 sm:px-6">
      <ChainApp {...data} site={siteLinks()} focus={link} />
      <SiteFooter site={siteLinks()} />
    </main>
  );
}
