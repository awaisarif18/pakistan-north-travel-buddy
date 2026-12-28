"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MONTHS } from "@/lib/season";
import { Scene } from "./scene";

type Row = { slug: string; name: string; kind: string; season: string; months: number[] };

/** Pick a month, see the places whose stated season covers it. */
export function Months({ places }: { places: Row[] }) {
  const [month, setMonth] = useState(5);
  useEffect(() => { // Start on the next month with a real choice of places: in winter, people are planning for spring.
    const now = new Date().getMonth(), next = Array.from({ length: 12 }, (_, i) => (now + i) % 12);
    setMonth(next.find((m) => places.filter((p) => p.months.includes(m)).length >= 8) ?? now);
  }, [places]);
  const open = places.filter((p) => p.months.includes(month)).sort((a, b) => a.months.length - b.months.length || a.name.localeCompare(b.name));
  return (
    <section className="bg-ice">
      <div className="mx-auto max-w-[80rem] px-5 py-20 sm:px-8 sm:py-28">
        <h2 className="display text-[clamp(2rem,4.6vw,3.5rem)]">When are you going?</h2>
        <div className="mt-8 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-12" role="group" aria-label="Month">
          {MONTHS.map((name, m) => {
            const count = places.filter((p) => p.months.includes(m)).length;
            return <button key={name} type="button" aria-pressed={m === month} onClick={() => setMonth(m)} className={`rounded-xl py-2.5 font-bold leading-tight ${m === month ? "bg-night text-white" : "bg-white hover:bg-glow-soft"}`}><span aria-hidden>{name.slice(0, 3)}</span><span className="sr-only">{name}, </span><span className={`block text-[0.85rem] font-medium ${m === month ? "text-white/80" : "text-muted"}`}>{count}<span className="sr-only"> places</span></span></button>;
          })}
        </div>
        <p className="mt-6 max-w-[44em] text-lg" aria-live="polite">{open.length ? `${open.length} ${open.length === 1 ? "place is" : "places are"} in season in ${MONTHS[month]}.` : `We have no place with a stated season in ${MONTHS[month]}. Most high roads and treks are under snow; ask about the lower valleys.`}</p>
        <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 lg:grid-cols-4">
          {open.slice(0, 8).map((p) => (
            <li key={p.slug}><Link href={`/places/${p.slug}`} className="group block"><Scene slug={p.slug} small className="aspect-[3/2] rounded-xl" /><span className="mt-2.5 block text-lg font-bold leading-tight group-hover:underline">{p.name}</span><span className="text-[0.95rem] text-muted">{p.season}</span></Link></li>
          ))}
        </ul>
        {open.length > 8 && <p className="mt-8"><Link className="link" href={`/places?month=${month + 1}`}>See all {open.length} for {MONTHS[month]}</Link></p>}
      </div>
    </section>
  );
}
