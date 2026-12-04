import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import "../globals.css";

export const viewport: Viewport = { themeColor: "#07070a" };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const base = process.env.PUBLIC_URL ?? "http://localhost:3000";
  return {
    metadataBase: new URL(base),
    title: t("title"),
    description: t("description"),
    openGraph: { title: t("title"), description: t("description"), type: "website", siteName: "THE BIGGEST CHAIN" },
    twitter: { card: "summary_large_image" },
    alternates: { languages: { en: "/", pt: "/pt" }, types: { "text/plain": "/llms.txt" } },
    icons: { icon: "/icon.svg" },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={locale === "pt" ? "pt-BR" : "en"}>
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
