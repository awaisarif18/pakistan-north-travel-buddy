"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePassport } from "@/lib/passport-store";
import { NorthMap } from "./north-map";

// A trip up the highway and its side roads, in the order someone would drive it. Shown as an example, never as anyone's numbers.
const ROUTE = ["murree", "balakot", "naran", "babusar-pass", "chilas", "fairy-meadows", "gilgit", "naltar-valley", "hunza-valley", "attabad-lake", "passu", "khunjerab-pass", "skardu", "shigar", "deosai", "khaplu", "ratti-gali-lake", "kalam", "kumrat-valley", "chitral"];

/** On the home page: the map paints itself as it comes into view. Someone who has a map already sees their own. */
export function PaintHome() {
  const { ready, passport } = usePassport(), mine = Object.keys(passport.visits), own = ready && mine.length > 0;
  const place = useRef<HTMLDivElement>(null), [shown, setShown] = useState(0);
  useEffect(() => {
    const el = place.current!, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer: ReturnType<typeof setInterval> | undefined;
    const watch = new IntersectionObserver(([entry]) => { // Only while it can be seen.
      clearInterval(timer);
      if (!entry!.isIntersecting) return;
      if (calm) setShown(ROUTE.length); else timer = setInterval(() => setShown((n) => { if (n >= ROUTE.length) clearInterval(timer); return Math.min(ROUTE.length, n + 1); }), 420);
    }, { threshold: 0.4 });
    watch.observe(el);
    return () => { watch.disconnect(); clearInterval(timer); };
  }, []);
  return (
    <section aria-labelledby="paint" className="passport-paper">
      <div className="mx-auto grid max-w-[80rem] items-center gap-x-14 gap-y-8 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:py-24">
        <div>
          <h2 id="paint" className="leading-none"><span className="lettered text-[clamp(2.2rem,10.4vw,4.3rem)] lg:text-[clamp(3rem,4.5vw,4.1rem)]" data-c="Paint the north">Paint the north</span></h2>
          <p className="mt-5 max-w-[32rem] text-[1.2rem] font-semibold leading-snug">{own ? `Your map has ${mine.length} ${mine.length === 1 ? "place" : "places"} on it. Where to next?` : "Tick every place you’ve been and your map gets its colours. Put your name on a truck, and share it."}</p>
          <div className="mt-6 flex flex-wrap gap-3"><Link href="/safarnama" className="solid-button text-lg">{own ? "Open my passport" : "Start my map"}</Link><Link href="/safarnama/card" className="quiet-button min-h-12">Make a truck card</Link></div>
        </div>
        <div ref={place} className="rotate-[0.800deg] border-[10px] border-white shadow-lift sm:border-[14px]"><NorthMap painted={own ? mine : ROUTE.slice(0, shown)} lively={false} label="A map of Pakistan’s north, drawn in pencil, with visited places painted in bright colours" /></div>
      </div>
    </section>
  );
}
