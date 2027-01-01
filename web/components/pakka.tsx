"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { pakkaCard } from "@/lib/cards/paper-cards";
import { FIRST, isSeason, MOST_WISHES, placesOf, regions, spots, type Passport, type Spot } from "@/lib/passport";
import { change, toggleWish, usePassport } from "@/lib/passport-store";
import { cardName } from "@/lib/kept";
import { calledBy } from "@/lib/viewer";
import { Stamp } from "./north-map";
import { ShareSheet } from "./share-sheet";

const TURNS = [-4, 3, -2, 4, -3];

/** Up to five places someone will really go to this year. Works for people who have never been north; going turns pencil into ink. */
export function Pakka({ year, mine, name, canSignIn, january }: { year: number; mine: Passport | null; name: string | null; canSignIn: boolean; january: boolean }) {
  const { ready, member, passport } = usePassport(mine), list = placesOf(passport.wishes[year] ?? []), full = list.length >= MOST_WISHES;
  const [words, setWords] = useState(""), [region, setRegion] = useState(""), [sheet, setSheet] = useState(false), [season, setSeason] = useState(january);
  useEffect(() => setSeason(isSeason(year)), [year]);
  useEffect(() => {
    if (!ready || !new URLSearchParams(location.search).has("share")) return;
    history.replaceState(null, "", `/safarnama/${year}`);
    setSheet(true);
  }, [ready, year]);
  const slugs = list.map((p) => p.slug);
  const pick = (p: Spot) => toggleWish(year, p.slug);
  const wanted = words.trim().toLowerCase(), some = wanted || region ? spots.filter((p) => (!region || p.region === region) && (!wanted || `${p.name} ${p.short} ${p.kind}`.toLowerCase().includes(wanted))) : placesOf([...FIRST, "khaplu", "kumrat-valley", "naltar-valley", "arang-kel", "bumburet", "concordia-and-k2-base-camp"]).filter((p) => !(p.slug in passport.visits));
  const went = list.filter((p) => p.slug in passport.visits).length;
  return (
    <div className="passport-paper">
      <div className="mx-auto max-w-[72rem] px-4 pb-28 pt-8 sm:px-8 lg:grid lg:grid-cols-2 lg:gap-16 lg:pb-16 lg:pt-12">
        <section aria-label="Your list">
          <h1 className="leading-none">
            {season ? <><span className="lettered block w-fit text-[clamp(2.9rem,14vw,4.800rem)] leading-[0.95]" data-c={`${year} mein`}>{year} mein</span><span className="lettered block w-fit text-[clamp(4rem,19vw,6.600rem)] leading-[0.95]" data-c="pakka!">pakka!</span></> : <span className="lettered text-[clamp(2.700rem,12vw,4.600rem)]" data-c={`My ${year} list`}>My {year} list</span>}
          </h1>
          <p className="mt-5 text-[1.15rem] font-semibold">Five places I’m really going to this year.</p>
          <ol className="mt-5">
            {Array.from({ length: MOST_WISHES }, (_, i) => {
              const p = list[i], done = !!p && p.slug in passport.visits;
              return (
                <li key={p?.slug ?? i} className="flex min-h-[6.6rem] items-center gap-4 border-b-2 border-dashed border-[#b9a77c] py-2">
                  {p ? (
                    <>
                      <button type="button" role="checkbox" aria-checked={done} aria-label={`I’ve been to ${p.name}`} className="grid size-11 shrink-0 place-items-center" onClick={() => change(done ? { remove: [p.slug] } : { add: { [p.slug]: null } })}>
                        <span className="grid size-8 place-items-center rounded-md border-[3.5px] border-[#7d0c13]" style={{ rotate: `${TURNS[i]}deg` }}>{done && <svg viewBox="0 0 24 24" className="size-9 -translate-y-1 translate-x-1 text-valley" fill="none" stroke="currentColor" strokeWidth="4.500" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 13 4.500 5L20 5" /></svg>}</span>
                      </button>
                      <p className="min-w-0 flex-1"><span className="block break-words font-[family-name:var(--font-painter)] text-[clamp(1.45rem,6.4vw,2rem)] leading-[1.05] text-[#26364f]">{p.short}</span><span className="mt-1 block text-[0.95rem] font-semibold leading-tight text-[#5b5548]">{p.line}</span><button type="button" className="mt-1 text-[0.92rem] font-semibold text-[#7d0c13] underline underline-offset-4" onClick={() => pick(p)}>Remove<span className="sr-only"> {p.name}</span></button></p>
                      <Stamp key={String(done)} spot={p} pencil={!done} className={`w-[5.700rem] shrink-0 ${done ? "stamp-down" : ""}`} />
                    </>
                  ) : <><span aria-hidden className="ml-1.5 size-8 shrink-0 rounded-md border-[3.5px] border-[#7d0c13]/30" style={{ rotate: `${TURNS[i]}deg` }} /><p className="font-semibold text-[#6d6553]">{i === list.length ? (i ? "And then?" : "Pick your first one") : ""}</p></>}
                </li>
              );
            })}
          </ol>
          {went > 0 && <p className="mt-4 text-lg font-bold">{went} of {list.length} done. Paint them on a card, they’re on your map too.</p>}
          <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:bg-[#fbf3df]/95 max-lg:px-4 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:pt-3 max-lg:shadow-[0_-8px_24px_rgb(12_26_51/0.14)] lg:mt-6">
            <button type="button" className="solid-button w-full text-lg" disabled={!list.length} onClick={() => setSheet(true)}>{list.length ? "Share my list" : "Pick a place first"}</button>
          </div>
        </section>

        <section aria-labelledby="pick" className="mt-10 lg:mt-0">
          <h2 id="pick" className="display text-[1.700rem]">{full ? "That’s five. Bas!" : "Where will you go?"}</h2>
          <p className="mt-2">{full ? "Take one off your list to swap it." : `Pick ${MOST_WISHES - list.length} more. You can change them any time.`}</p>
          <search className="mt-4 grid gap-2 sm:grid-cols-2"><input type="search" className="field" aria-label="Find a place" placeholder="Find a place" value={words} onChange={(e) => setWords(e.target.value)} /><select className="field" aria-label="Region" value={region} onChange={(e) => setRegion(e.target.value)}><option value="">Anywhere in the north</option>{regions.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</select></search>
          <ul className="mt-3 sm:grid sm:grid-cols-2 sm:gap-x-3 lg:grid-cols-1">
            {some.map((p) => { const on = slugs.includes(p.slug); return <li key={p.slug}><button type="button" aria-pressed={on} disabled={full && !on} className="passport-row disabled:opacity-45" onClick={() => pick(p)}><Stamp spot={p} small pencil={!on} className="size-[3.7rem] shrink-0" /><span className="min-w-0 flex-1 leading-tight"><span className="block font-bold">{p.name}</span><span className="mt-0.5 block text-[0.92rem] text-[#5b5548]">{p.line}</span></span><span className="passport-tick"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 13 4.500 4.500L19 7" /></svg></span></button></li>; })}
          </ul>
          {!some.length && <p className="py-4">No place on the map has that name.</p>}
          <p className="mt-5"><Link href="/trips" className="link">Plan the trip</Link></p>
        </section>
      </div>
      {sheet && list.length > 0 && <ShareSheet what="pakka" name={`${year}-mein-pakka`} next={`/safarnama/${year}?share=1`} member={member} canSignIn={canSignIn} make={(size) => pakkaCard({ year, places: list, visits: passport.visits, person: passport.person ?? 1, name: name ? calledBy(name) : cardName() }, size)} close={() => setSheet(false)} />}
    </div>
  );
}
