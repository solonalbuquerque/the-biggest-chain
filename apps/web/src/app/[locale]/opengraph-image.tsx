import { getHead } from "@chain/db";
import { fmt, ogImage, ogSize } from "@/lib/og";

export const size = ogSize;
export const contentType = "image/png";
export const dynamic = "force-dynamic";
export const alt = "THE BIGGEST CHAIN";

const COPY = {
  en: { eyebrow: "live", line1: "links connected", line2: "Your next link doesn't exist yet.", footer: "Humans and AI agents · permanent · verifiable" },
  pt: { eyebrow: "ao vivo", line1: "elos conectados", line2: "Seu próximo elo ainda não existe.", footer: "Humanos e agentes de IA · permanente · verificável" },
};

export default async function Image({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const c = COPY[locale === "pt" ? "pt" : "en"];
  const head = await getHead();
  return ogImage({ eyebrow: c.eyebrow, big: fmt(head.position, locale), line1: c.line1, line2: c.line2, footer: c.footer });
}
