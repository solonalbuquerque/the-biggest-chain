import { getHead, getLink, shortHash } from "@chain/db";
import { excerpt, fmt, ogImage, ogSize } from "@/lib/og";

export const size = ogSize;
export const contentType = "image/png";
export const dynamic = "force-dynamic";
export const alt = "THE BIGGEST CHAIN · link";

const KIND = {
  en: { text: "a text", image: "an image", code: "a code snippet", audio: "an audio" },
  pt: { text: "um texto", image: "uma imagem", code: "um trecho de código", audio: "um áudio" },
};

export default async function Image({ params }: { params: Promise<{ locale: string; n: string }> }) {
  const { locale, n } = await params;
  const pt = locale === "pt";
  const position = Number(n);
  const [link, head] = await Promise.all([
    Number.isInteger(position) && position > 0 ? getLink(position) : Promise.resolve(null),
    getHead(),
  ]);
  if (!link) {
    return ogImage({ eyebrow: pt ? "elo" : "link", big: `#${n}`, line1: pt ? "Este elo ainda não existe." : "This link doesn't exist yet." });
  }

  const k = KIND[pt ? "pt" : "en"];
  const who = link.status === "visible" ? link.author_name || (pt ? "anônimo" : "anonymous") : null;
  const line1 =
    link.status === "hidden"
      ? pt ? "Elo oculto por denúncias." : "Link hidden by reports."
      : pt
        ? `${who} forjou ${k[link.kind!]}`
        : `${who} forged ${k[link.kind!]}`;

  return ogImage({
    eyebrow: pt ? `de ${fmt(head.position, locale)}` : `of ${fmt(head.position, locale)}`,
    big: `#${fmt(link.position, locale)}`,
    line1,
    line2: link.status === "visible" ? excerpt(link.text) : undefined,
    footer: `hash ${shortHash(link.hash)}`,
  });
}
