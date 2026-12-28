"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import road from "@/content/road.json";
import type { PhotoInfo } from "@/lib/photos";
import { Arrow } from "./ui";

export type Stop = { name: string; km: number; words: string; href: string | null; photo: PhotoInfo };

const HIGH = 5000, LAND = 0.84; // The profile's box: 5,000 m tall, sea level at 84% of its height.
const n = (value: number) => Math.round(value).toLocaleString("en");
const heightAt = (km: number) => {
  const at = Math.min(road.heights.length - 1, Math.max(0, km / road.every)), i = Math.floor(at);
  return road.heights[i]! + ((road.heights[i + 1] ?? road.heights[i]!) - road.heights[i]!) * (at - i);
};
const top = (m: number) => (LAND - (m / HIGH) * 0.72) * 100;
const INKS = [["#1b3547", 0], ["#2d5258", 900], ["#628070", 1700], ["#a87478", 2500], ["#e0a183", 3300], ["#ffe9d6", 4300]] as const;
const LINE = road.heights.map((m, i) => `${((i * road.every) / road.km) * 100},${top(m).toFixed(2)}`).join(" L");

/** A drive up the Karakoram Highway: swiping the photos moves the jeep along the road at its real heights. It never moves by itself. */
export function Drive({ stops }: { stops: Stop[] }) {
  const track = useRef<HTMLUListElement>(null), jeep = useRef<HTMLDivElement>(null), body = useRef<SVGSVGElement>(null);
  const km = useRef<HTMLSpanElement>(null), metres = useRef<HTMLSpanElement>(null), done = useRef<HTMLDivElement>(null), frame = useRef(0);

  const place = useCallback(() => {
    const list = track.current;
    if (!list || !jeep.current) return;
    const cards = [...list.children] as HTMLElement[], middle = list.scrollLeft + list.clientWidth / 2;
    const centre = cards.map((c) => c.offsetLeft + c.offsetWidth / 2);
    // The first and last cards cannot reach the middle, so the ends of the scroll count as the ends of the road.
    const end = list.scrollWidth - list.clientWidth, points = centre.map((c) => Math.min(end, Math.max(0, c - list.clientWidth / 2)));
    const at = middle - list.clientWidth / 2;
    let i = 0;
    while (i < points.length - 2 && at > points[i + 1]!) i++;
    const span = points[i + 1]! - points[i]!, t = span > 0 ? Math.min(1, Math.max(0, (at - points[i]!) / span)) : 0;
    const here = stops[i]!.km + (stops[i + 1]!.km - stops[i]!.km) * t, m = heightAt(here);
    const box = jeep.current.parentElement!, rise = ((top(heightAt(here + 5)) - top(heightAt(here - 5))) / 100) * box.clientHeight, run = (10 / road.km) * box.clientWidth;
    jeep.current.style.left = `clamp(1.9rem, ${(here / road.km) * 100}%, calc(100% - 1.9rem))`;
    jeep.current.style.top = `${top(m)}%`;
    if (body.current) body.current.style.rotate = `${Math.max(-32, Math.min(32, (Math.atan2(rise, run) * 180) / Math.PI))}deg`;
    if (done.current) done.current.style.width = `${(here / road.km) * 100}%`;
    if (km.current) km.current.textContent = n(here);
    if (metres.current) metres.current.textContent = n(m);
    const nearest = points.reduce((best, p, k) => (Math.abs(p - at) < Math.abs(points[best]! - at) ? k : best), 0);
    list.dataset.at = String(nearest);
    cards.forEach((c, k) => c.toggleAttribute("data-here", k === nearest));
  }, [stops]);

  useEffect(() => {
    place();
    const later = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(place); };
    const list = track.current!;
    list.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => { cancelAnimationFrame(frame.current); list.removeEventListener("scroll", later); window.removeEventListener("resize", later); };
  }, [place]);

  const go = (to: number) => {
    const list = track.current!, card = list.children[Math.max(0, Math.min(stops.length - 1, to))] as HTMLElement;
    list.scrollTo({ left: card.offsetLeft + card.offsetWidth / 2 - list.clientWidth / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  // A mouse can throw the photos along like a finger does.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  return (
    <section className="overflow-hidden bg-linear-to-b from-night-deep via-[#28476f] via-55% to-[#a38a9f] text-white" aria-label="A drive up the Karakoram Highway">
      <div className="mx-auto flex max-w-[80rem] flex-wrap items-end justify-between gap-x-10 gap-y-4 px-5 pt-12 sm:px-8 sm:pt-14">
        <div>
          <h2 className="display text-[clamp(2rem,4vw,3.1rem)]">Drive it from here first</h2>
          <p className="mt-3 text-lg font-medium text-white/85">Swipe up the Karakoram Highway, from Islamabad to the Chinese border.</p>
        </div>
        <div className="flex items-end gap-6 sm:gap-8">
          <p className="whitespace-nowrap leading-none"><span ref={km} className="display text-[2.4rem] tabular-nums">0</span><span className="ml-1.5 text-white/75">of {n(road.km)} km</span></p>
          <p className="whitespace-nowrap leading-none"><span ref={metres} className="display inline-block min-w-[3.1ch] text-right text-[2.4rem] tabular-nums">{n(road.heights[0]!)}</span><span className="ml-1.5 text-white/75">m high</span></p>
        </div>
      </div>

      <ul ref={track} tabIndex={0} aria-label="Photos along the road"
        className="mt-6 flex cursor-grab snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-1 [scrollbar-width:none] active:cursor-grabbing sm:px-[max(2rem,calc((100vw-80rem)/2+2rem))] data-dragging:snap-none data-dragging:select-none"
        onKeyDown={(e) => { const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (step) { e.preventDefault(); go(Number(track.current!.dataset.at ?? 0) + step); } }}
        onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button === 0) drag.current = { x: e.clientX, left: track.current!.scrollLeft, moved: false }; }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; if (Math.abs(e.clientX - d.x) > 5) { d.moved = true; track.current!.dataset.dragging = ""; } if (d.moved) track.current!.scrollLeft = d.left - (e.clientX - d.x); }}
        onPointerUp={() => { const d = drag.current; drag.current = null; if (d?.moved) { delete track.current!.dataset.dragging; go(Number(track.current!.dataset.at)); } }}
        onPointerLeave={() => { if (drag.current?.moved) { delete track.current!.dataset.dragging; go(Number(track.current!.dataset.at)); } drag.current = null; }}
        onClickCapture={(e) => { if ("dragging" in track.current!.dataset) { e.preventDefault(); e.stopPropagation(); } }}>
        {stops.map((s, i) => (
          <li key={s.name} className="group relative h-[clamp(19rem,48svh,31rem)] w-[min(82vw,46rem)] shrink-0 snap-center overflow-hidden rounded-3xl bg-night">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/photos/${s.photo.file}.webp`} alt={s.photo.alt} width={s.photo.width} height={s.photo.height} loading={i < 2 ? "eager" : "lazy"} draggable={false} className="size-full object-cover opacity-60 transition-opacity duration-500 group-data-here:opacity-100" style={{ objectPosition: `50% ${s.photo.focus}%` }} />
            <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-night-deep/90 via-night-deep/55 to-transparent px-6 pb-5 pt-24 sm:px-8 sm:pb-7">
              <h3 className="display text-[clamp(1.7rem,3.4vw,2.6rem)]">{s.name}</h3>
              <p className="mt-2 max-w-[30em] text-[1.05rem] font-medium leading-snug">{s.words}</p>
              <p className="mt-3 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 text-[0.85rem]">
                {s.href ? <Link href={s.href} draggable={false} className="link text-base">See {s.name}</Link> : <span />}
                <a href={s.photo.page} target="_blank" rel="noopener" draggable={false} className="text-white/75 hover:underline">Photo: {s.photo.artist}, {s.photo.licence}</a>
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="relative h-[clamp(9.5rem,24svh,14rem)]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          <defs><clipPath id="drive-land"><path d={`M0,100 L${LINE} L100,100Z`} /></clipPath></defs>
          <g clipPath="url(#drive-land)">{INKS.map(([ink, from], i) => { const y = i === INKS.length - 1 ? 0 : top(INKS[i + 1]![1]); return <rect key={ink} width="100" y={y} height={(i ? top(from) : 100) - y + 0.3} fill={ink} />; })}</g>
          <path d={`M${LINE}`} fill="none" stroke="rgb(255 255 255 / 0.4)" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        <div ref={done} className="absolute inset-y-0 left-0 w-0 overflow-hidden"><svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-y-0 left-0 h-full w-screen" aria-hidden><path d={`M${LINE}`} fill="none" stroke="#f39a64" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg></div>
        {stops.map((s, i) => <button key={s.name} type="button" onClick={() => go(i)} title={s.name} aria-label={`Go to ${s.name}, km ${s.km}`} className="group/dot absolute grid size-9 -translate-1/2 place-items-center" style={{ left: `clamp(0.6rem, ${(s.km / road.km) * 100}%, calc(100% - 0.6rem))`, top: `${top(heightAt(s.km))}%` }}><span className="size-3 rounded-full border-2 border-night-deep bg-white group-hover/dot:scale-150 group-hover/dot:bg-glow" /></button>)}
        <div ref={jeep} className="pointer-events-none absolute left-0 -translate-x-1/2 -translate-y-full" aria-hidden>
          <svg ref={body} viewBox="0 0 64 40" className="h-9 origin-bottom drop-shadow-[0_3px_5px_rgb(12_26_51/0.5)] sm:h-11">
            <path d="M4 14 9 4h27l8 10h13a4 4 0 0 1 4 4v11H3V17z" fill="#f39a64" stroke="#0c1a33" strokeWidth="2.500" strokeLinejoin="round" />
            <path d="M11 7.500h9V14H8zM23 7.500h11.500L39.500 14H23z" fill="#e2e8f5" stroke="#0c1a33" strokeWidth="1.500" /><path d="M10 1.500h26" stroke="#0c1a33" strokeWidth="3" strokeLinecap="round" /><path d="M3 21.500h58" stroke="#fff" strokeWidth="2" /><circle cx="58" cy="19" r="1.800" fill="#fff" />
            {[16, 48].map((x) => <g key={x}><circle cx={x} cy="30" r="8" fill="#0c1a33" /><circle cx={x} cy="30" r="3.200" fill="#e2e8f5" /></g>)}
          </svg>
        </div>
        <div className="absolute right-5 bottom-4 flex gap-2 sm:right-8">
          {([[-1, "Back down the road"], [1, "Further up the road"]] as const).map(([step, label]) => <button key={step} type="button" aria-label={label} onClick={() => go(Number(track.current!.dataset.at ?? 0) + step)} className="grid size-12 place-items-center rounded-full bg-white text-night-deep shadow-lift hover:bg-glow"><Arrow className={`size-6 ${step < 0 ? "rotate-180" : ""}`} /></button>)}
        </div>
      </div>
    </section>
  );
}
