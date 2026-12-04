import { ImageResponse } from "next/og";

export const ogSize = { width: 1200, height: 630 };

const INK = "#07070a";
const BONE = "#f3efe6";
const DIM = "#8d8a83";
const MOLTEN = "#ffb020";

function Knots() {
  return (
    <svg width="120" height="76" viewBox="0 0 64 40">
      <rect x="4" y="8" width="30" height="24" rx="12" fill="none" stroke={MOLTEN} strokeWidth="6" />
      <rect x="30" y="8" width="30" height="24" rx="12" fill="none" stroke={BONE} strokeWidth="6" />
    </svg>
  );
}

export function ogImage(opts: { eyebrow: string; big: string; line1: string; line2?: string; footer?: string }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: `radial-gradient(900px 500px at 50% -100px, rgba(255,176,32,0.22), ${INK} 70%)`,
          backgroundColor: INK,
          color: BONE,
          padding: "64px 72px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <Knots />
            <div style={{ display: "flex", fontSize: 34, fontWeight: 900, letterSpacing: -1 }}>
              THE BIGGEST&nbsp;<span style={{ color: MOLTEN }}>CHAIN</span>
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 24, color: DIM, letterSpacing: 4, textTransform: "uppercase" }}>
            {opts.eyebrow}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 170, fontWeight: 900, letterSpacing: -6, color: MOLTEN, lineHeight: 1 }}>
            {opts.big}
          </div>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 800, letterSpacing: -1.5, marginTop: 18 }}>
            {opts.line1}
          </div>
          {opts.line2 && (
            <div style={{ display: "flex", fontSize: 34, color: DIM, marginTop: 12, maxWidth: 1050 }}>{opts.line2}</div>
          )}
        </div>

        <div style={{ display: "flex", fontSize: 24, color: DIM }}>{opts.footer ?? ""}</div>
      </div>
    ),
    ogSize,
  );
}

export function fmt(n: number, locale: string) {
  return new Intl.NumberFormat(locale === "pt" ? "pt-BR" : "en-US").format(n);
}

export function excerpt(s: string | null | undefined, max = 110) {
  if (!s) return undefined;
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? `“${one.slice(0, max - 1)}…”` : `“${one}”`;
}
