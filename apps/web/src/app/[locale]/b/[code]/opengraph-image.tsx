import { getBaton } from "@chain/db";
import { excerpt, fmt, ogImage, ogSize } from "@/lib/og";

export const size = ogSize;
export const contentType = "image/png";
export const dynamic = "force-dynamic";
export const alt = "THE BIGGEST CHAIN · baton";

export default async function Image({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  const pt = locale === "pt";
  const baton = /^[A-Za-z0-9]{4,32}$/.test(code) ? await getBaton(code) : null;

  if (!baton) {
    return ogImage({
      eyebrow: pt ? "bastão" : "baton",
      big: "→",
      line1: pt ? "A corrente está aberta." : "The chain is open.",
      line2: pt ? "Forje o seu elo." : "Forge your link.",
    });
  }

  const origin = fmt(baton.origin.position, locale);
  const d = baton.distance;
  const line2 = baton.used
    ? pt
      ? `Este bastão já virou o elo #${fmt(baton.used_by_position ?? 0, locale)}. A corrente continua aberta.`
      : `This baton already became link #${fmt(baton.used_by_position ?? 0, locale)}. The chain is still open.`
    : d === 0
      ? pt
        ? `Entregue no elo #${origin} · ninguém passou na frente ainda.`
        : `Handed at link #${origin} · nobody has jumped ahead yet.`
      : pt
        ? `Entregue no elo #${origin} · a corrente já está ${fmt(d, locale)} ${d === 1 ? "elo" : "elos"} à frente.`
        : `Handed at link #${origin} · the chain is ${fmt(d, locale)} ${d === 1 ? "link" : "links"} ahead.`;

  return ogImage({
    eyebrow: pt ? "bastão" : "baton",
    big: `+${fmt(d, locale)}`,
    line1: pt ? "Você recebeu o bastão." : "You've been handed the baton.",
    line2,
    footer: excerpt(baton.origin.status === "visible" ? baton.origin.text : null, 90) ?? (pt ? "Publique antes que a distância aumente." : "Publish before the distance grows."),
  });
}
