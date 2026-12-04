"use client";

import type { ChainHead, PublicLink } from "@chain/db/types";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SiteLinks } from "@/lib/site";
import { AgentsCard } from "./AgentsCard";
import { BatonBanner, type BatonInfo } from "./BatonBanner";
import { ChainKnot } from "./ChainKnot";
import { Composer, type ForgedResult } from "./Composer";
import { ForgedPanel } from "./ForgedPanel";
import { Hero } from "./Hero";
import { LinkCard } from "./LinkCard";

function merge(list: PublicLink[], incoming: PublicLink[]): PublicLink[] {
  const map = new Map(list.map((l) => [l.position, l]));
  for (const l of incoming) map.set(l.position, l);
  return [...map.values()].sort((a, b) => b.position - a.position);
}

export function ChainApp({
  initialHead,
  initialLinks,
  initialNextBefore,
  baton: initialBaton = null,
  focus = null,
  site,
}: {
  initialHead: ChainHead;
  initialLinks: PublicLink[];
  initialNextBefore: number | null;
  baton?: BatonInfo | null;
  focus?: PublicLink | null;
  site: SiteLinks;
}) {
  const t = useTranslations("feed");
  const [head, setHead] = useState(initialHead);
  const [links, setLinks] = useState(initialLinks);
  const [nextBefore, setNextBefore] = useState(initialNextBefore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [live, setLive] = useState(false);
  const [baton, setBaton] = useState(initialBaton);
  const [batonOpen, setBatonOpen] = useState(!!initialBaton);
  const [forged, setForged] = useState<ForgedResult | null>(null);
  const [focused, setFocused] = useState(focus);
  const topRef = useRef<number>(initialLinks[0]?.position ?? 0);

  const advanceHead = useCallback((h: ChainHead) => {
    setHead((cur) => (h.position > cur.position ? h : cur));
  }, []);

  const refreshTop = useCallback(async () => {
    const res = await fetch("/api/v1/links?limit=20").then((r) => r.json());
    setLinks((cur) => merge(cur, res.links));
  }, []);

  // Live updates over SSE.
  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.addEventListener("head", (e) => {
      const h = JSON.parse((e as MessageEvent).data) as ChainHead;
      if (h.position > topRef.current) void refreshTop(); // missed links while away
      advanceHead(h);
    });
    es.addEventListener("link", (e) => {
      const { link, head: h } = JSON.parse((e as MessageEvent).data) as { link: PublicLink; head: ChainHead };
      if (link.position > topRef.current + 1 && topRef.current > 0) void refreshTop();
      setLinks((cur) => merge(cur, [link]));
      setFresh((s) => new Set(s).add(link.position));
      advanceHead(h);
    });
    es.addEventListener("status", (e) => {
      const { link } = JSON.parse((e as MessageEvent).data) as { link: PublicLink };
      setLinks((cur) => cur.map((l) => (l.position === link.position ? link : l)));
      setFocused((f) => (f && f.position === link.position ? link : f));
    });
    return () => es.close();
  }, [advanceHead, refreshTop]);

  useEffect(() => {
    topRef.current = links[0]?.position ?? 0;
  }, [links]);

  useEffect(() => {
    if (focus) document.getElementById("focus")?.scrollIntoView({ block: "center" });
  }, [focus]);

  async function loadMore() {
    if (!nextBefore || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/v1/links?before=${nextBefore}&limit=20`).then((r) => r.json());
      setLinks((cur) => merge(cur, res.links));
      setNextBefore(res.next_before);
    } finally {
      setLoadingMore(false);
    }
  }

  // Infinite scroll.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), {
      rootMargin: "600px",
    });
    io.observe(el);
    return () => io.disconnect();
  });

  function onForged(r: ForgedResult) {
    setForged(r);
    setLinks((cur) => merge(cur, [r.link]));
    setFresh((s) => new Set(s).add(r.link.position));
    advanceHead({ position: r.link.position, hash: r.link.hash });
    if (baton && r.baton_outcome !== "none") {
      setBaton({ ...baton, used: true, used_by_position: r.baton_outcome === "consumed" ? r.link.position : baton.used_by_position });
      setBatonOpen(false);
    }
  }

  const headLink = links[0] && links[0].position === head.position ? links[0] : null;
  const activeBaton = baton && baton.origin && !baton.used ? baton.code : null;

  return (
    <>
      <Hero count={head.position} headHash={head.hash} live={live} site={site} />

      {baton && batonOpen && (
        <BatonBanner baton={baton} headPosition={head.position} onDismiss={() => setBatonOpen(false)} />
      )}

      {focused && (
        <div id="focus" className="mb-10 scroll-mt-6">
          <LinkCard link={focused} highlight anchor={false} />
        </div>
      )}

      <Composer nextPosition={head.position + 1} headLink={headLink} batonCode={activeBaton} onForged={onForged} />

      <AgentsCard origin={site.origin} />

      <section className="mt-16">
        <h2 className="mb-6 flex items-center justify-center gap-3 font-mono text-xs uppercase tracking-[0.3em] text-dim">
          <span className="h-px w-10 bg-line" />
          {t("title")}
          <span className="h-px w-10 bg-line" />
        </h2>

        <ol className="chain-spine flex flex-col items-center">
          {links.map((l, i) => {
            const older = links[i + 1];
            return (
              <li key={l.position} className="flex w-full flex-col items-center">
                <LinkCard
                  link={l}
                  fresh={fresh.has(l.position)}
                  highlight={focused?.position === l.position}
                  olderHash={older && older.position === l.position - 1 ? older.hash : null}
                />
                {l.position > 1 && <ChainKnot className="relative z-10 my-1 h-11 w-7" hot={fresh.has(l.position)} />}
              </li>
            );
          })}
        </ol>

        <div ref={sentinel} />
        {nextBefore ? (
          <div className="mt-4 text-center">
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="rounded-full border border-line px-5 py-2 text-sm text-dim transition hover:border-molten hover:text-molten"
            >
              {loadingMore ? "…" : t("loadMore")}
            </button>
          </div>
        ) : (
          links.length > 0 && (
            <p className="mt-6 text-center font-mono text-xs uppercase tracking-[0.2em] text-dim">◆ {t("genesis")}</p>
          )
        )}
      </section>

      {forged && (
        <ForgedPanel
          result={forged}
          handedFrom={forged.link.handed_from}
          onClose={() => {
            setForged(null);
            document.getElementById(`link-${forged.link.position}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
        />
      )}
    </>
  );
}
