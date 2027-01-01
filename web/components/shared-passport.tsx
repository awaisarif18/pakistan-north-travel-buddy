"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { badgesOf } from "@/lib/badges";
import { togetherCard } from "@/lib/cards/book-cards";
import { countEvent } from "@/lib/invite";
import { cardName } from "@/lib/kept";
import { placesOf, spots, type Passport, type Spot } from "@/lib/passport";
import { usePassport } from "@/lib/passport-store";
import { calledBy } from "@/lib/viewer";
import { Medal } from "./badges";
import { NorthMap } from "./north-map";
import { OwnerPage } from "./owner-page";
import { Head, Label, Paper } from "./passport-parts";
import { ShareSheet } from "./share-sheet";
import { Stamp } from "./stamp";

type View = "theirs" | "both" | "mine";
/** Places as stamps in a row that wraps, with the rest behind a button. */
function Stamps({ title, urdu, places, pencil = false }: { title: string; urdu: string; places: Spot[]; pencil?: boolean }) {
  const [all, setAll] = useState(false), shown = all ? places : places.slice(0, 12);
  if (!places.length) return null;
  return (
    <section className="pt-11">
      <Head urdu={urdu}>{title}</Head>
      <ul className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">{shown.map((s) => <li key={s.slug}><Link href={`/places/${s.slug}`} prefetch={false} aria-label={s.name} className="block transition-[scale] hover:scale-105 motion-reduce:transition-none"><Stamp spot={s} pencil={pencil} className="w-full" /></Link></li>)}</ul>
      {places.length > shown.length && <button type="button" className="quiet-button mt-5" onClick={() => setAll(true)}>Show all {places.length}</button>}
    </section>
  );
}

/** Someone's passport as their friends see it, and both maps painted together for a friend who has one. */
export function SharedPassport({ id, name, person, places, badges, mine, viewer, canSignIn }: { id: string; name: string; person: number; places: string[]; badges: string[]; mine: Passport | null; viewer: string | null; canSignIn: boolean }) {
  const { ready, member, passport } = usePassport(mine), own = passport.link?.id === id, yours = useMemo(() => Object.keys(passport.visits), [passport]), compares = ready && !own && placesOf(yours).length > 0;
  const [view, setView] = useState<View>("theirs"), [sheet, setSheet] = useState(false), [typed, setTyped] = useState("");
  const theirs = placesOf(places), known = new Set(yours), had = new Set(places), both = theirs.filter((s) => known.has(s.slug)), onlyThem = theirs.filter((s) => !known.has(s.slug)), onlyYou = placesOf(yours).filter((s) => !had.has(s.slug)), together = theirs.length + onlyYou.length;
  const painted = view === "theirs" ? places : view === "mine" ? yours : [...places, ...onlyYou.map((s) => s.slug)], earned = badgesOf({ visits: Object.fromEntries(places.map((s) => [s, null])), claims: [] }).map((b) => ({ ...b, got: badges.includes(b.id) })).filter((b) => b.got);
  useEffect(() => { // Their own map first, then the other one joins it.
    if (!ready) return;
    setTyped(cardName());
    try { if (!own) localStorage.setItem("north-friend", JSON.stringify({ id, name })); } catch { /* No way back from the map, then. */ }
    if (new URLSearchParams(location.search).has("share") && compares) setSheet(true);
    if (location.search) history.replaceState(null, "", `/p/${id}`);
    if (!compares) return;
    countEvent("compared");
    const timer = setTimeout(() => setView("both"), 1900);
    return () => clearTimeout(timer);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const figure = (value: number, label: string, main = false) => <div><dd className={`figure ${main ? "text-[clamp(5.5rem,22vw,9rem)] text-[#7d0c13]" : "text-[clamp(2.3rem,9vw,3.4rem)]"}`}>{value}</dd><dt className="mt-2"><Label className={main ? "text-[1rem] text-[#7d0c13]" : "text-[0.84rem]"}>{label}</Label></dt></div>;
  return (
    <>
      <div className="desk pb-12 pt-8 sm:pt-11">
        <div className="mx-auto max-w-[76rem] px-4 sm:px-8">
          <h1 className="text-[clamp(1.9rem,7.6vw,4rem)] font-black leading-[0.95] tracking-[-0.045em] [font-stretch:125%]"><span className="break-words">{name}’s</span> passport of the north</h1>
          <div className="mt-7 grid items-start gap-7 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-10">
            <div>
              <div className="overflow-hidden rounded-2xl border-[7px] border-white bg-[#f6ecd4] shadow-lift sm:border-[12px]"><NorthMap painted={painted} lively={false} gold={compares && view === "both" ? both.map((s) => s.slug) : undefined} label={`A map of Pakistan’s north with ${painted.length} of ${spots.length} places painted`} /></div>
              {compares
                ? <div role="group" aria-label="Whose map" className="mt-4 grid grid-cols-3 gap-2">{([["theirs", name], ["both", "Together"], ["mine", "You"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={view === v} className="whose" onClick={() => setView(v)}><span className="truncate">{label}</span></button>)}</div>
                : <p className="mt-4 text-[1.1rem] leading-snug"><strong>{theirs.length} of {spots.length} places painted.</strong> The rest is still in pencil.</p>}
            </div>
            <div className="mx-auto w-full max-w-[25rem] [&>.book-page]:!w-full [&>.book-page]:!rounded-2xl [&>.book-page]:!animate-none"><OwnerPage name={name} person={person} slugs={places} badges={earned.length} /></div>
          </div>
        </div>
      </div>
      <Paper>
        <div className="mx-auto max-w-[76rem] px-4 pb-16 pt-10 sm:px-8 sm:pt-14">
          {own ? (
            <p className="rounded-2xl bg-white/75 px-5 py-4 text-[1.05rem]">This is how your friends see your page. <Link href="/safarnama" className="link">Back to my map</Link></p>
          ) : compares ? (
            <section aria-labelledby="together">
              <Head id="together" urdu="دونوں نے مل کر">{name} and you</Head>
              <div className="mt-6 grid items-end gap-x-14 gap-y-7 border-y-2 border-[#7d0c13]/70 py-7 md:grid-cols-[auto_1fr_auto]">
                <dl>{figure(together, "painted together", true)}</dl>
                <dl className="grid grid-cols-3 gap-4">{figure(both.length, "you both know")}{figure(onlyThem.length, `only ${name}`)}{figure(onlyYou.length, "only you")}</dl>
                <button type="button" className="solid-button px-6" onClick={() => setSheet(true)}>Share it</button>
              </div>
              <Stamps title={`Ask ${name} about these`} urdu="ان سے پوچھیں" places={onlyThem} />
              <Stamps title="You both know" urdu="دونوں گئے" places={both} />
            </section>
          ) : (
            <section aria-labelledby="yours" className="grid items-center gap-6 rounded-3xl bg-night p-6 text-white sm:p-9 md:grid-cols-[1fr_auto]">
              <div><h2 id="yours" className="display text-[clamp(1.7rem,6vw,2.7rem)]">How many do you share with {name}?</h2><p className="mt-3 max-w-[34rem] text-[1.08rem] text-white/85">Tick the places you’ve been, then come back to see both maps painted together. Free, and old trips count.</p></div>
              <Link href="/safarnama" className="solid-button px-7 text-lg">Start my map</Link>
            </section>
          )}
          {earned.length > 0 && <section className="pt-12"><Head urdu="تمغے">{own ? "Your" : `${name}’s`} badges</Head><ul className="mt-6 grid grid-cols-3 gap-x-3 gap-y-7 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-5">{earned.map((b) => <li key={b.id}><Medal badge={b} /></li>)}</ul></section>}
          {!compares && <Stamps title={own ? "Your stamps" : `${name}’s stamps`} urdu="مہریں" places={[...theirs].reverse()} />}
        </div>
      </Paper>
      {sheet && <ShareSheet what="together" name="painted-together" next={`/p/${id}?share=1`} member={member} canSignIn={canSignIn} make={(size) => togetherCard({ mine: yours, theirs: places, names: [viewer ? calledBy(viewer) : typed || "Me", name], people: [passport.person ?? 1, person] }, size)} close={() => setSheet(false)} />}
    </>
  );
}
