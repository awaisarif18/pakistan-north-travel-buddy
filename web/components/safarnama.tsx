"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import truck from "@/content/truck.json";
import { badgesOf, nearly, needs } from "@/lib/badges";
import { mapCard } from "@/lib/cards/paper-cards";
import { opened } from "@/lib/invite";
import { badgeOf, personOf } from "@/lib/north-map";
import { FIRST, isSeason, pakkaYears, placesOf, progress, highest, rankOf, regions, soClose, spots, type Passport, type Spot } from "@/lib/passport";
import { change, toggle, usePassport } from "@/lib/passport-store";
import { cardName } from "@/lib/kept";
import { calledBy } from "@/lib/viewer";
import { NorthMap } from "./north-map";
import { Stamp } from "./stamp";
import { Offer } from "./invite";
import { Head, Label } from "./passport-parts";
import { LinkBox } from "./link-box";
import { People } from "./people";
import { Scene } from "./scene";
import { ShareSheet } from "./share-sheet";
import { NameBoard, Painted } from "./truck-back";
import { Arrow, Notice } from "./ui";

const Check = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 13 4.500 4.500L19 7" /></svg>;
const metres = (s: Spot) => (s.height ? `${s.height.toLocaleString("en")} m` : s.kind);
const ASK_AT = 3; // From this many places on, a guest is told that only this browser knows them.

/** One place on the list: tap it, and its stamp goes from pencil to ink. */
function Row({ spot, on, when }: { spot: Spot; on: boolean; when?: string | null }) {
  const before = useRef(on), fresh = on && !before.current;
  return (
    <li className="flex items-center">
      <button type="button" aria-pressed={on} className="passport-row min-w-0 flex-1" onClick={() => { before.current = on; toggle(spot.slug); }}>
        <Stamp key={String(on)} spot={spot} when={when} small pencil={!on} className={`size-[3.7rem] shrink-0 ${fresh ? "stamp-down" : ""}`} />
        <span className="min-w-0 flex-1 leading-tight"><span className="block font-bold">{spot.name}</span><span className="mt-0.5 block text-[0.92rem] text-muted">{spot.line}</span><span className="sr-only">{spot.seen ? ". Tick it if you have seen it." : ". Tick it if you have been there."}</span></span>
        <span className="passport-tick"><Check /></span>
      </button>
      <Link href={`/places/${spot.slug}`} prefetch={false} aria-label={`About ${spot.name}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-night/5 hover:text-ink"><Arrow className="size-5" /></Link>
    </li>
  );
}

/** The best-known places with a picture, so that the first paint lands within seconds. */
function First({ visits }: { visits: Passport["visits"] }) {
  return (
    <section aria-labelledby="first" className="pt-7">
      <Head id="first" urdu="کہاں کہاں گئے؟">Where have you been?</Head>
      <p className="mt-2 text-muted">Tap the ones you know. Old trips count, and nobody checks: it’s your diary.</p>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {placesOf(FIRST).map((spot) => {
          const on = spot.slug in visits;
          return (
            <li key={spot.slug}>
              <button type="button" aria-pressed={on} className="passport-tile group" onClick={() => toggle(spot.slug)}>
                <Scene slug={spot.slug} small className="aspect-[4/3]" />
                <span className="absolute inset-0 bg-linear-to-t from-night-deep/85 via-night-deep/10 via-55% to-transparent" />
                {on && <span className="absolute right-2 top-2 grid size-[4.6rem] place-items-center rounded-full bg-[#fbf3df]/95 shadow-lift"><Stamp spot={spot} small className="stamp-down size-16" /></span>}
                <span className="absolute inset-x-3 bottom-2.5 text-[1.05rem] font-bold leading-tight text-white">{spot.short}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Every place of the map, region by region, with how much of each is painted. */
function Places({ visits }: { visits: Passport["visits"] }) {
  const [words, setWords] = useState(""), [open, setOpen] = useState<Set<string>>(new Set());
  const wanted = words.trim().toLowerCase(), found = wanted ? spots.filter((s) => `${s.name} ${s.short} ${s.kind}`.toLowerCase().includes(wanted)) : null;
  const list = (some: Spot[]) => <ul className="sm:grid sm:grid-cols-2 sm:gap-x-3 lg:grid-cols-1 xl:grid-cols-2">{some.map((s) => <Row key={s.slug} spot={s} on={s.slug in visits} when={visits[s.slug]} />)}</ul>;
  return (
    <section aria-labelledby="places" className="pt-9">
      <Head id="places" urdu="تمام مقامات">All {spots.length} places</Head>
      <input type="search" className="field mt-4" aria-label="Find a place" placeholder="Find a place" value={words} onChange={(e) => setWords(e.target.value)} />
      {found ? (
        <div className="mt-3">{found.length ? list(found) : <p className="py-4">No place on the map has that name. Some smaller ones are still missing.</p>}</div>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {progress(visits).map((r) => {
            const on = open.has(r.slug);
            return (
              <li key={r.slug}>
                <button type="button" aria-expanded={on} className="flex w-full items-center gap-3 rounded-lg py-3.5 text-left" onClick={() => setOpen((was) => { const next = new Set(was); if (!next.delete(r.slug)) next.add(r.slug); return next; })}>
                  <span className="w-[42%] font-bold leading-tight sm:w-[38%]">{r.name}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded-full bg-[#dfe5f1]"><span className="block h-full origin-left rounded-full transition-transform duration-500 ease-out-soft motion-reduce:transition-none" style={{ background: r.colour, transform: `scaleX(${r.part})` }} /></span>
                  <span className="w-[4.2rem] text-right text-[0.95rem] font-semibold tabular-nums text-muted">{r.done} of {r.all}</span>
                  <svg viewBox="0 0 24 24" className={`size-5 shrink-0 text-muted transition-transform ${on ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
                </button>
                {on && <div className="pb-3">{list(spots.filter((s) => s.region === r.slug))}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** A nudge that is true: a badge one place away, the last places of a region, or the nearest one they have not been to. */
function SoClose({ passport }: { passport: Passport }) {
  const near = useMemo(() => soClose(passport.visits), [passport]), badge = useMemo(() => nearly(badgesOf(passport)), [passport]);
  if (badge)
    return (
      <Link href={`/safarnama/badges?open=${badge.id}`} className="group flex items-center gap-4 rounded-3xl bg-glow-soft p-4 pr-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={badgeOf(badge.id, false)} alt="" className="size-24 shrink-0 transition-[rotate] duration-500 group-hover:rotate-12 motion-reduce:transition-none" />
        <span className="leading-snug"><Label className="text-[0.86rem] text-ember">So close</Label><span className="mt-1 block text-[1.2rem] font-extrabold leading-tight">{needs(badge)}</span></span>
      </Link>
    );
  if (!near) return null;
  const spot = near.kind === "region" ? near.missing[0]! : near.to, more = near.kind === "region" ? near.missing.length : 1;
  return (
    <div className="flex items-center gap-4 rounded-3xl bg-glow-soft p-4 pr-5">
      <Stamp spot={spot} pencil className="size-24 shrink-0" />
      <p className="leading-snug"><Label className="text-[0.86rem] text-ember">So close</Label><span className="mt-1 block text-[1.2rem] font-extrabold leading-tight">{near.kind === "region" ? `${more === 1 ? "One more place" : `${more} more places`} and all of ${near.region} is painted: ${near.missing.map((s) => s.short).join(", ")}` : `${near.to.short} is ${Math.max(2, Math.round(near.km))} km from ${near.from.short}, in a straight line`}</span></p>
    </div>
  );
}

/** A card that opens when someone reaches the next rank. */
function RankUp({ name, words, number, person, share, close }: { name: string; words: string; number: number; person: number; share: () => void; close: () => void }) {
  useEffect(() => { const timer = setTimeout(close, 8000); return () => clearTimeout(timer); }, [close]);
  return (
    <div role="status" className="rank-up">
      <NameBoard><Painted words={name} slowly plain /></NameBoard>
      <div className="flex items-center gap-4 p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={personOf(person)} alt="" className="size-16 shrink-0 rounded-full border-4 border-[#ffd21f]" />
        <p className="flex-1 leading-tight"><span className="block text-white/80">Rank {number} of 5</span><span className="block text-lg font-bold">{words}</span></p>
        <button type="button" className="solid-button px-4" onClick={share}>Share</button>
      </div>
      <button type="button" aria-label="Close" className="absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-night-deep/70 text-xl hover:bg-night-deep" onClick={close}>×</button>
    </div>
  );
}

/** Keeping the map, for a guest who asks for it. */
function Keep({ close }: { close: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); box.current?.focus(); opened("card"); }, []);
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="keep-title" className="invite-dialog" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <Offer id="keep-title" moment="passport" board="Your passport" title="Keep your map" text="Join free, and it’s on every phone you sign in to. Everything you ticked comes with you." next="/safarnama" close={() => box.current?.close()} />
    </dialog>
  );
}

/**
 * The passport. It starts as a pencil map and one question; with the first place it gets its owner's name board, traveler and rank.
 * On a phone the map stays at the top while the places under it are ticked, so the paint is always seen landing.
 */
export function Safarnama({ mine, name, canSignIn }: { mine: Passport | null; name: string | null; canSignIn: boolean }) {
  const { ready, member, passport, failed } = usePassport(mine), { visits } = passport, slugs = useMemo(() => Object.keys(visits), [visits]), count = placesOf(slugs).length;
  const { rank, number, next, missing, part } = rankOf(count), person = passport.person ?? 1;
  const [showsOwner, setShowsOwner] = useState(!!mine && Object.keys(mine.visits).length > 0), [starter, setStarter] = useState(true), [sheet, setSheet] = useState(false), [keeping, setKeeping] = useState(false), [choosing, setChoosing] = useState(false), [risen, setRisen] = useState(0), [barSeen, setBarSeen] = useState(true), [linking, setLinking] = useState(false), [friend, setFriend] = useState<{ id: string; name: string } | null>(null), [year, setYear] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null), best = useRef<number | null>(null), faces = useRef<HTMLDialogElement>(null);

  useEffect(() => { // Once, when the passport is known: what the page opens with.
    if (!ready) return;
    setStarter(count < 5);
    setYear(pakkaYears().at(-1)!);
    best.current = number;
    try { const it = JSON.parse(localStorage.getItem("north-friend") ?? "null"); if (/^[\w-]{12}$/.test(it?.id) && typeof it.name === "string") setFriend({ id: it.id, name: it.name.slice(0, 40) }); } catch { /* Nobody to compare with. */ }
    const query = new URLSearchParams(location.search);
    if (query.get("share") && count) setSheet(true);
    if (query.size) history.replaceState(null, "", "/safarnama");
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // The top changes from the title to its owner only while it is out of the way of a finger.
    if (!count || showsOwner) return;
    const turn = () => { if (scrollY < 40 || matchMedia("(width >= 64rem)").matches) setShowsOwner(true); };
    turn();
    addEventListener("scroll", turn, { passive: true });
    return () => removeEventListener("scroll", turn);
  }, [count, showsOwner]);
  useEffect(() => {
    if (!ready || best.current === null || number <= best.current) return;
    best.current = number;
    if (number > 1) setRisen(number); // The first one comes with the first tick, and must not cover what is being ticked.
  }, [ready, number]);
  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setBarSeen(entry!.isIntersecting));
    watch.observe(bar.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => { if (choosing) faces.current?.showModal(); }, [choosing]);

  const all = useMemo(() => badgesOf(passport), [passport]), earned = all.filter((b) => b.got).length, badges = all.length, done = progress(visits).filter((r) => r.done).length, top = highest(visits);
  const owner = showsOwner && count > 0, [closeRank] = useState(() => () => setRisen(0));
  const total = <span key={count} className={`passport-number ${ready && count ? "passport-bump" : ""}`}>{count}</span>;
  const pakka = year && isSeason(year) ? `${year} mein pakka!` : year ? `My ${year} list` : "My list";
  return (
    <div className="mx-auto max-w-[80rem] pb-20 sm:px-6 lg:px-8 lg:pt-6">
      <div className="passport-grid">
        <div className="passport-side">
          {owner ? (
            <div className="overflow-hidden bg-night text-white sm:mt-4 sm:rounded-3xl lg:mt-0">
              <h1 className="sr-only">{name ? `${calledBy(name)}’s passport of the north` : "Your passport of the north"}</h1>
              <NameBoard><Painted words={name ? calledBy(name) : "Safarnama"} plain={!name} /></NameBoard>
              <div className="flex items-center gap-4 px-4 pb-4 pt-3 sm:px-6 sm:pb-5">
                <button type="button" aria-label="Choose who you are" className="group relative shrink-0" onClick={() => setChoosing(true)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={personOf(person)} alt="" className="size-[5.4rem] rounded-full border-[5px] border-[#ffd21f] sm:size-28" />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-md bg-white px-2 text-[0.8rem] font-bold text-ink shadow group-hover:bg-glow">Change</span>
                </button>
                <div className="min-w-0 flex-1">
                  <Label urdu="درجہ" className="text-[0.86rem] text-[#ffd98a]">{rank ? `Rank ${number} of 5` : "No rank yet"}</Label>
                  <p className={`mt-1 font-black leading-[0.95] tracking-[-0.035em] [font-stretch:125%] ${(rank?.name.length ?? 0) > 12 ? "text-[clamp(1.35rem,6.2vw,1.9rem)]" : "text-[clamp(1.9rem,9vw,2.7rem)]"}`}>{rank?.name ?? "First place?"}</p>
                  <p className="mt-1.5 text-[0.95rem]">{next ? `${missing} more ${missing === 1 ? "place" : "places"} to ${next.name}` : "There is no rank above this one"}</p>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/20"><div className="h-full origin-left rounded-full bg-glow transition-transform duration-700 ease-out-soft motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(0.03, part)})` }} /></div>
                </div>
              </div>
              <dl className="grid grid-cols-[1fr_1fr_1.7fr] border-t border-white/20">
                {([["Regions", <>{done} <small className="text-[0.95rem] font-bold text-white/70">of {regions.length}</small></>, "/safarnama/stamps"], ["Badges", <>{earned} <small className="text-[0.95rem] font-bold text-white/70">of {badges}</small></>, "/safarnama/badges"], ["Highest reached", top ? <>{top.height!.toLocaleString("en")} <small className="text-[0.95rem] font-bold text-white/70">m, {top.short}</small></> : "—", "/safarnama/stamps"]] as const).map(([label, value, href]) => <div key={label} className="border-white/20 px-3 pb-3.5 pt-2.5 not-first:border-l sm:px-5"><dt><Label className="text-[0.72rem] text-white/75">{label}</Label></dt><dd className="mt-1 text-[1.5rem] font-black leading-none tracking-tight [font-stretch:118%]"><Link href={href} className="hover:text-[#ffd98a]">{value}</Link></dd></div>)}
              </dl>
            </div>
          ) : (
            <div className="px-5 pb-5 pt-7 sm:px-0 sm:pt-9 lg:pt-4">
              <h1><span className="lettered text-[clamp(2.1rem,10.6vw,4.3rem)] leading-none" data-c="Paint the north">Paint the north</span></h1>
              <p className="mt-4 max-w-[30rem] text-[1.15rem] font-semibold leading-snug">Every place you’ve been gets its colours. The rest stays in pencil until you go.</p>
            </div>
          )}
          <div className="passport-map sm:pt-3">
            <div className="relative overflow-hidden bg-[#f6ecd4] shadow-lift sm:rounded-t-3xl">
              <NorthMap painted={slugs} onToggle={toggle} label={`A map of Pakistan’s north with ${count} of ${spots.length} places painted`}>
                {!barSeen && <p aria-hidden className="absolute left-2 top-2 rounded-lg bg-night px-2.5 py-1 text-[0.95rem] font-bold text-white lg:hidden">{total} of {spots.length}</p>}
              </NorthMap>
            </div>
          </div>
          <div ref={bar} className="bg-white px-4 py-3 shadow-lift sm:rounded-b-3xl sm:px-6">
            <div className="flex items-center justify-between gap-4">
              <p className="text-[1.2rem] font-extrabold leading-tight">{total} of {spots.length} painted</p>
              <button type="button" className="solid-button shrink-0 px-5" disabled={!count} onClick={() => setSheet(true)}>Share my map</button>
            </div>
            {!member && ready && canSignIn && count >= ASK_AT && <p className="mt-2.5 border-t border-line pt-2.5 leading-snug">Only this browser knows your map so far. <button type="button" className="link" onClick={() => setKeeping(true)}>Keep it, free</button></p>}
            {ready && count >= ASK_AT && (member || canSignIn) && <p className="mt-2.5 border-t border-line pt-2.5 leading-snug">{passport.link ? "Your public page is on. " : "Who else has been there? "}<button type="button" className="link" onClick={() => (member ? setLinking(true) : setKeeping(true))}>{passport.link ? "Send the link" : "Compare with friends"}</button></p>}
            {friend && count > 0 && <p className="mt-2.5 rounded-xl bg-glow-soft px-4 py-3 leading-snug">See your map together with {friend.name}’s. <Link href={`/p/${friend.id}`} className="link">Compare now</Link></p>}
            {failed && <div className="mt-3"><Notice tone="warning">{member ? "Your last change isn’t saved yet. We’re trying again." : "Your passport could not be loaded. Please reload the page."}</Notice></div>}
          </div>
        </div>

        <div className="px-4 sm:px-0 lg:-mt-5">
          {starter && <First visits={visits} />}
          {count > 0 && <div className="pt-6"><SoClose passport={passport} /></div>}
          <Places visits={visits} />
          <section aria-label="More from your passport" className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Link href="/safarnama/crew" className="group relative isolate flex min-h-44 flex-col justify-end overflow-hidden rounded-3xl bg-[#0e5db0] p-5 text-white shadow-lift sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <span aria-hidden className="absolute right-4 top-5 flex -space-x-4 transition-transform duration-500 ease-out-soft group-hover:-translate-x-1 motion-reduce:transition-none">{[2, 3, 8, 5].map((n) => <img key={n} src={personOf(n)} alt="" loading="lazy" className="size-[4.4rem] rounded-full border-4 border-[#ffd21f] sm:size-20" />)}<span className="grid size-[4.4rem] place-items-center rounded-full border-4 border-dashed border-[#ffd21f] bg-[#0b4a8c] text-3xl font-extrabold text-[#ffd21f] sm:size-20">+</span></span>
              <span className="display block text-[1.5rem]">Six friends, one truck</span><span className="mt-1.5 block max-w-[24rem] font-medium leading-snug">Name your trip, send the link, and everyone takes a window.</span>
            </Link>
            <Link href="/safarnama/trip" className="group passport-paper relative isolate flex min-h-44 items-center gap-4 overflow-hidden rounded-3xl p-5 shadow-lift sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <span className="min-w-0 flex-1"><span className="display block text-[1.5rem]">Three photos, one trip</span><span className="mt-1.5 block max-w-[22rem] font-medium leading-snug">Your photos on a passport page, each with its place’s stamp.</span></span>
              <span aria-hidden className="relative h-32 w-36 shrink-0 sm:w-44">{[["art-attabad", "left-0 top-1 -rotate-6 group-hover:-rotate-12"], ["art-passu", "right-0 top-7 rotate-6 group-hover:rotate-12"]].map(([art, where]) => <span key={art} className={`absolute block w-[6.2rem] bg-white p-1 pb-4 shadow-lift transition-[rotate] duration-500 ease-out-soft motion-reduce:transition-none ${where}`}><img src={truck[art as "art-passu"]} alt="" loading="lazy" className="aspect-[5/4] w-full object-cover" /></span>)}</span>
            </Link>
            <Link href="/safarnama/card" className="group relative isolate block min-h-60 overflow-hidden rounded-3xl bg-[#2b2a5a] text-white shadow-lift">
              {/* eslint-disable @next/next/no-img-element */}
              <img src={truck.dusk} alt="" loading="lazy" className="absolute inset-0 -z-10 size-full object-cover" />
              <span className="absolute right-4 top-4 -z-10 block w-[9.400rem] overflow-hidden transition-transform duration-500 ease-out-soft group-hover:-translate-y-1 motion-reduce:transition-none"><img src={truck["art-ratti-gali"]} alt="" loading="lazy" className="absolute left-[8%] top-[17%] h-[36%] w-[84%] object-cover" /><img src={truck["wide-small"]} alt="" loading="lazy" className="relative w-full" /></span>
              {/* eslint-enable @next/next/no-img-element */}
              <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-night-deep via-night-deep/85 to-transparent p-5 pt-14"><span className="display block text-[1.4rem]">Put yourself on a truck</span><span className="mt-1.5 block font-medium leading-snug">Your photo and your name, painted.</span></span>
            </Link>
            <Link href={`/safarnama/${year ?? pakkaYears().at(-1)}`} className="passport-paper block min-h-60 rounded-3xl p-5 shadow-lift">
              <span className="lettered text-[1.42rem] leading-tight" data-c={pakka} suppressHydrationWarning>{pakka}</span>
              <span className="mt-2 block font-semibold leading-snug">Pick five places you’ll really go to this year.</span>
              <span className="mt-4 flex gap-2" aria-hidden>{placesOf((year && passport.wishes[year]) || ["deosai", "khaplu", "kumrat-valley"]).slice(0, 3).map((s) => <Stamp key={s.slug} spot={s} small pencil={!(s.slug in visits)} className="size-[4.6rem]" />)}</span>
            </Link>
          </section>
        </div>
      </div>

      {risen > 0 && !sheet && <RankUp name={rank?.name ?? ""} words={rank?.words ?? ""} number={risen} person={person} share={() => { setRisen(0); setSheet(true); }} close={closeRank} />}
      {linking && <LinkBox link={passport.link} name={name ? calledBy(name) : ""} close={() => setLinking(false)} />}
      {keeping && <Keep close={() => setKeeping(false)} />}
      {sheet && <ShareSheet what="map" name="my-north" next="/safarnama?share=1" member={member} canSignIn={canSignIn} make={(size) => mapCard({ visits, person, name: name ? calledBy(name) : cardName() }, size)} close={() => setSheet(false)} />}
      {choosing && (
        <dialog ref={faces} aria-labelledby="faces" className="share-box" onClose={() => setChoosing(false)} onClick={(e) => { if (e.target === faces.current) faces.current.close(); }}>
          <div className="p-5 sm:p-6"><h2 id="faces" className="display mb-4 text-[1.5rem]">Who are you?</h2><People person={person} pick={(p) => change({ person: p })} /><button type="button" className="solid-button mt-5 w-full" onClick={() => faces.current?.close()}>That’s me</button></div>
        </dialog>
      )}
    </div>
  );
}
