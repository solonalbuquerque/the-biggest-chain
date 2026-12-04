"use client";

import { useLocale } from "next-intl";
import { useTransition } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

export function LangToggle() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();

  const go = (next: "en" | "pt") => {
    if (next === locale) return;
    start(() => {
      router.replace(pathname, { locale: next, scroll: false });
    });
  };

  return (
    <div className={`flex items-center gap-1 font-mono text-xs ${pending ? "opacity-50" : ""}`}>
      {(["en", "pt"] as const).map((l) => (
        <button
          key={l}
          onClick={() => go(l)}
          className={`rounded px-2 py-1 uppercase transition ${
            l === locale ? "bg-bone text-ink" : "text-dim hover:text-bone"
          }`}
          aria-pressed={l === locale}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
