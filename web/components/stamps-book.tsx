"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { stampsCard } from "@/lib/cards/book-cards";
import { cardName } from "@/lib/kept";
import { badgesOf } from "@/lib/badges";
import { FIRST, nextDoor, placesOf, spots, type Passport, type Spot } from "@/lib/passport";
import { change, usePassport } from "@/lib/passport-store";
import { MONTHS } from "@/lib/season";
import { dateOf, INKS, PER_PAGE, SEASON_WORDS, seasonOf, type Season } from "@/lib/stamps";
import { calledBy } from "@/lib/viewer";
import { OwnerPage } from "./owner-page";
import { Crest, Head, Paper } from "./passport-parts";
import { ShareSheet } from "./share-sheet";
import { Stamp } from "./stamp";
import { BookSwitch } from "./truck-switch";
import { Arrow } from "./ui";

/** Where the i-th stamp of a page lands: three across and four down, never quite in line. */
const spotAt = (i: number, tilt: number) => ({ left: `${18 + (i % 3) * 32 + (tilt % 5) * 0.35}%`, top: `${19.2 + Math.floor(i / 3) * 22.9 + ((tilt * 7) % 5) * 0.3}%` });

function Cover() {
  return (
    <div className="book-page book-cover"><div className="flex h-full flex-col items-center justify-between px-[7cqw] py-[9cqw] text-center">
      <p className="label foil text-[4.9cqw] tracking-[0.16em]">Passport of the north</p>
      <div><Crest className="mx-auto w-[58cqw]" /><p className="foil mt-[6cqw] text-[12.6cqw] font-black leading-none tracking-[-0.04em] [font-stretch:125%]">Safarnama</p><p lang="ur" dir="rtl" className="urdu foil text-[12.5cqw] leading-[1.75]">سفرنامہ</p></div>
      <p className="label foil text-[3.7cqw] tracking-[0.16em]">North Tours</p>
    </div></div>
  );
}

/** One page of stamps. Places that are still missing are there in pencil, where the next ones will go. */
function Page({ number, places, next, visits, open }: { number: number; places: Spot[]; next: Spot[]; visits: Passport["visits"]; open: (s: Spot) => void }) {
  return (
    <Paper rosette className="book-page [contain-intrinsic-size:27rem_38rem] [content-visibility:auto]">
      <div className="grid grid-cols-3 items-center px-[6cqw] pt-[2.4cqw] text-[#7d0c13]"><span className="label text-[3cqw]">Stamps</span><span className="code text-center text-[3.5cqw] font-bold">{String(number).padStart(2, "0")}</span><span lang="ur" dir="rtl" className="urdu text-right text-[3.6cqw] leading-none">مہریں</span></div>
      <ul>{[...places, ...next].map((s, i) => { const on = s.slug in visits; return <li key={s.slug}><button type="button" className="book-stamp" style={spotAt(i, s.tilt)} aria-label={on ? `${s.name}${visits[s.slug] ? `, ${dateOf(visits[s.slug])}` : ", no month yet"}` : `${s.name}, still to go`} onClick={() => open(s)}><Stamp spot={s} when={visits[s.slug]} pencil={!on} /></button></li>; })}</ul>
    </Paper>
  );
}

/** One stamp up close: when it was, or that it was. */
function Close({ spot, when, on, close }: { spot: Spot; when: string | null; on: boolean; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [year, setYear] = useState(when?.slice(0, 4) ?? ""), [month, setMonth] = useState(when?.slice(5) ?? ""), season = seasonOf(when), now = new Date().getFullYear();
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  const write = (y: string, m: string) => { setYear(y); setMonth(y ? m : ""); change({ add: { [spot.slug]: y ? (m ? `${y}-${m}` : y) : "" } }); };
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="stamp-name" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <Paper rosette className="grid place-items-center pb-3 pt-6"><Stamp key={`${on}${when ?? ""}`} spot={spot} when={when} pencil={!on} className={`w-60 ${on ? "stamp-down" : ""}`} /></Paper>
      <div className="space-y-4 p-5 sm:p-6">
        <div><h2 id="stamp-name" className="display text-[1.7rem]">{spot.name}</h2><p className="mt-1.5 text-muted">{spot.line}</p></div>
        {on ? (
          <>
            <fieldset><legend className="label mb-2 text-[0.86rem]">When were you there?</legend>
              <div className="grid grid-cols-2 gap-2">
                <select className="field" aria-label="Year" value={year} onChange={(e) => write(e.target.value, month)}><option value="">No date</option>{Array.from({ length: 50 }, (_, i) => String(now - i)).map((y) => <option key={y}>{y}</option>)}</select>
                <select className="field" aria-label="Month" value={month} disabled={!year} onChange={(e) => write(year, e.target.value)}><option value="">Any month</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}</select>
              </div>
            </fieldset>
            <p className="min-h-6 font-semibold" role="status" style={season ? { color: INKS[season] } : undefined}>{season ? `${SEASON_WORDS[season]}.` : ""}</p>
            <button type="button" className="solid-button w-full" onClick={() => box.current?.close()}>Done</button>
            <p className="flex flex-wrap justify-between gap-x-5 gap-y-1"><Link href={`/safarnama/card?place=${spot.slug}`} className="link">Make a truck card</Link><Link href={`/places/${spot.slug}`} className="link">About this place</Link><button type="button" className="font-semibold text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => { change({ remove: [spot.slug] }); box.current?.close(); }}>Take it out</button></p>
          </>
        ) : (
          <><button type="button" className="solid-button w-full" onClick={() => change({ add: { [spot.slug]: null } })}>{spot.seen ? "I’ve seen it" : "I’ve been here"}</button><p className="flex justify-between"><Link href={`/places/${spot.slug}`} className="link">How to get there</Link><button type="button" className="font-semibold text-muted hover:text-ink" onClick={() => box.current?.close()}>Not yet</button></p></>
        )}
      </div>
    </dialog>
  );
}

/** The stamps as a passport to leaf through: its cover, its owner, and twelve stamps to a page. */
export function StampsBook({ mine, name, canSignIn }: { mine: Passport | null; name: string | null; canSignIn: boolean }) {
  const { ready, member, passport } = usePassport(mine), { visits } = passport, places = useMemo(() => placesOf(Object.keys(visits)), [visits]);
  const [open, setOpen] = useState<Spot | null>(null), [sheet, setSheet] = useState(false), [at, setAt] = useState(0), [typed, setTyped] = useState("");
  const pages = useRef<HTMLDivElement>(null), called = name ? calledBy(name) : typed;
  const missing = places.length && places.length % PER_PAGE === 0 && places.length < spots.length ? PER_PAGE : (PER_PAGE - (places.length % PER_PAGE)) % PER_PAGE;
  const next = useMemo(() => (places.length ? nextDoor(visits, missing).map((n) => n.to) : placesOf(FIRST)), [visits, places.length, missing]);
  const leaves = Math.max(1, Math.ceil((places.length + (places.length % PER_PAGE === 0 && places.length < spots.length ? 1 : 0)) / PER_PAGE)), total = leaves + 2;
  const years = Object.values(visits).flatMap((w) => (w ? [w.slice(0, 4)] : [])).sort(), undated = places.filter((p) => !visits[p.slug]).length;

  const step = () => { const el = pages.current!, [a, b] = [...el.children] as HTMLElement[]; return b!.offsetLeft - a!.offsetLeft; };
  const turn = (by: number) => { const wide = matchMedia("(width >= 64rem)").matches; pages.current!.scrollBy({ left: by * step() * (wide ? 2 : 1), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); };
  useEffect(() => {
    if (!ready) return;
    setTyped(cardName());
    const query = new URLSearchParams(location.search), share = query.has("share") && places.length > 0;
    if (query.size) history.replaceState(null, "", "/safarnama/stamps");
    if (share) setSheet(true);
    // A phone shows one page: it opens at the newest stamps, with the cover and the owner to leaf back to.
    if (places.length && matchMedia("(width < 64rem)").matches) pages.current!.scrollTo({ left: step() * (1 + Math.ceil(places.length / PER_PAGE)), behavior: "instant" });
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = pages.current!, tell = () => setAt(Math.round(el.scrollLeft / step()));
    el.addEventListener("scroll", tell, { passive: true });
    return () => el.removeEventListener("scroll", tell);
  }, []);

  const page = Math.max(0, Math.min(leaves - 1, at - 2)), shown = places.slice(page * PER_PAGE, (page + 1) * PER_PAGE), forCard = shown.length >= 6 || places.length <= PER_PAGE ? shown : places.slice(-PER_PAGE); // A page that has only just begun would make a thin card.
  return (
    <div className="desk pb-14 pt-5 sm:pt-7">
      <div className="mb-7"><BookSwitch /></div>
      <div className="mx-auto max-w-[66rem] px-5 sm:px-8">
        <Head level="h1" urdu="مہریں">Stamps</Head>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <p className="max-w-[34rem] text-[1.08rem] leading-snug text-white/85">{places.length ? <><strong className="text-white">{places.length} of {spots.length}.</strong> Tap a stamp to write its month on it.{undated > 0 && ` ${undated === 1 ? "One has" : `${undated} have`} none yet.`}</> : "Every place has its own stamp, cut from its real skyline. Tap one you know."}</p>
          <button type="button" className="solid-button shrink-0 px-6" disabled={!places.length} onClick={() => setSheet(true)}>Share {places.length > PER_PAGE ? "this page" : "my stamps"}</button>
        </div>
      </div>
      <section aria-label="Your passport" className="book mt-5 max-lg:w-full">
        <div ref={pages} tabIndex={0} role="group" aria-label={`Pages, ${total} in all. Use the arrow keys to turn them.`} className="book-pages">
          <Cover />
          <OwnerPage name={called} person={passport.person ?? 1} slugs={Object.keys(visits)} badges={badgesOf(passport).filter((b) => b.got).length} since={years[0]} />
          {Array.from({ length: leaves }, (_, i) => <Page key={i} number={i + 1} places={places.slice(i * PER_PAGE, (i + 1) * PER_PAGE)} next={i === leaves - 1 ? next.slice(0, PER_PAGE) : []} visits={visits} open={setOpen} />)}
          {total % 2 === 1 && <Paper rosette className="book-page grid place-items-center max-lg:hidden"><p className="label text-[3.4cqw] text-[#7d0c13]/70">More pages when you need them</p></Paper>}
        </div>
        <div className="flex items-center justify-center gap-5">
          <button type="button" aria-label="Page back" disabled={at <= 0} onClick={() => turn(-1)} className="grid size-12 place-items-center rounded-full border-2 border-white/40 hover:border-white disabled:opacity-30"><Arrow className="size-5 rotate-180" /></button>
          <p className="code min-w-20 text-center text-[0.95rem]" role="status">{String(Math.min(total, at + 1)).padStart(2, "0")}<span className="opacity-60"> / {String(total).padStart(2, "0")}</span></p>
          <button type="button" aria-label="Next page" disabled={at >= total - 1} onClick={() => turn(1)} className="grid size-12 place-items-center rounded-full border-2 border-white/40 hover:border-white disabled:opacity-30"><Arrow className="size-5" /></button>
        </div>
      </section>
      <ul className="mx-auto mt-8 flex max-w-[66rem] flex-wrap justify-center gap-x-8 gap-y-2.5 px-5 text-[0.97rem] text-white/85">{(["blossom", "gold", "frost"] as Season[]).map((s) => <li key={s} className="flex items-center gap-2.5"><i className="size-4 shrink-0 rounded-full border-2 border-white/85" style={{ background: INKS[s] }} />{SEASON_WORDS[s]}</li>)}</ul>
      {open && <Close key={open.slug} spot={open} when={visits[open.slug] ?? null} on={open.slug in visits} close={() => setOpen(null)} />}
      {sheet && <ShareSheet what="stamps" name="my-stamps" next="/safarnama/stamps?share=1" member={member} canSignIn={canSignIn} make={(size) => stampsCard({ places: forCard, visits, total: places.length, name: called }, size)} close={() => setSheet(false)} />}
    </div>
  );
}
