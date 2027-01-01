"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { badgesOf, CLAIMED, nearly, needs, type Badge } from "@/lib/badges";
import { badgeCard, badgesCard } from "@/lib/cards/book-cards";
import { cardName } from "@/lib/kept";
import { badgeOf } from "@/lib/north-map";
import { spots, type Passport } from "@/lib/passport";
import { change, toggle, usePassport } from "@/lib/passport-store";
import { calledBy } from "@/lib/viewer";
import { Head, Label, Paper } from "./passport-parts";
import { ShareSheet } from "./share-sheet";
import { Stamp } from "./stamp";

/** How far along: a little mark for each place it takes, or a count when there are many. */
const Progress = ({ badge: b }: { badge: Badge }) => b.got || b.need === 1 ? null : b.need <= 5 ? <span className="pips mt-2" aria-hidden>{Array.from({ length: b.need }, (_, i) => <i key={i} data-on={i < b.have || undefined} />)}</span> : <span className="mt-1.5 block text-[0.92rem] font-semibold tabular-nums text-[#6d6553]">{b.have} of {b.need}</span>;

/** A badge as it hangs on the page. */
export function Medal({ badge: b, open }: { badge: Badge; open?: () => void }) {
  const inside = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={badgeOf(b.id, b.got)} alt="" width={336} height={336} loading="lazy" />
      <span className={`mt-1.5 block font-[family-name:var(--font-painter)] text-[clamp(1.02rem,4.5vw,1.35rem)] leading-[1.06] ${b.got ? "text-[#7d0c13]" : "text-[#6d6553]"}`}>{b.name}</span>
      <span className="mt-1 block text-[0.92rem] font-semibold leading-tight text-[#4a4438] [font-stretch:88%]">{b.words}</span>
      <Progress badge={b} />
    </>
  );
  return open ? <button type="button" className="badge-button" aria-label={`${b.name}: ${b.words}. ${b.got ? "Earned" : `${b.have} of ${b.need}`}`} onClick={open}>{inside}</button> : <div className="badge-button">{inside}<span className="sr-only">Earned</span></div>;
}

/** One badge up close: what it is for, and what is still missing. */
function Close({ badge: b, share, close }: { badge: Badge; share: () => void; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), claim = (CLAIMED as readonly string[]).includes(b.id);
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="badge-name" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <Paper rosette className="grid place-items-center overflow-hidden px-6 pb-5 pt-7 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={String(b.got)} src={badgeOf(b.id, b.got, true)} alt="" className={`w-64 ${b.got ? "badge-spin" : ""}`} />
        <h2 id="badge-name" className={`mt-2 ${b.got ? "" : "font-[family-name:var(--font-painter)] text-[2.1rem] leading-tight text-[#6d6553]"}`}>{b.got ? <span className="lettered text-[clamp(1.7rem,8.6vw,2.5rem)] leading-tight" data-c={b.name}>{b.name}</span> : b.name}</h2>
        <p className="mt-1.5 font-semibold text-[#4a4438]">{b.got ? `Earned: ${b.words}` : b.how}</p>
        {!b.got && <Progress badge={b} />}
      </Paper>
      <div className="space-y-4 p-5 sm:p-6">
        {claim && <button type="button" className={`${b.got ? "quiet-button justify-center" : "solid-button"} w-full`} onClick={() => change({ claims: { [b.id]: !b.got } })}>{b.got ? "Take it back" : "Yes, I did"}</button>}
        {!b.got && !claim && b.next.length > 0 && (
          <div><p className="label mb-1 text-[0.86rem]">{b.id === "blossom" || b.id === "snow" ? "Write the month on one of these" : "These would count"}</p>
            <ul className="-mx-2 max-h-[15rem] overflow-y-auto">{b.next.map((s) => (
              <li key={s.slug} className="flex items-center gap-1">
                {b.id === "blossom" || b.id === "snow"
                  ? <Link href="/safarnama/stamps" className="passport-row min-h-[3.6rem]"><Stamp spot={s} small className="size-12 shrink-0" /><span className="font-bold">{s.name}</span></Link>
                  : <><Link href={`/places/${s.slug}`} className="passport-row min-h-[3.6rem] min-w-0 flex-1"><Stamp spot={s} small pencil className="size-12 shrink-0" /><span className="min-w-0 leading-tight"><span className="block truncate font-bold">{s.name}</span><span className="block truncate text-[0.9rem] text-muted">{s.line}</span></span></Link><button type="button" className="chip min-h-10 shrink-0 px-3 text-[0.92rem]" onClick={() => toggle(s.slug)}>{s.seen ? "Seen it" : "Been there"}</button></>}
              </li>
            ))}</ul></div>
        )}
        {b.got && <button type="button" className="solid-button w-full text-lg" onClick={share}>Share this badge</button>}
        <button type="button" className="w-full rounded-lg py-1.5 font-semibold text-muted hover:text-ink" onClick={() => box.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}

/** All badges: what has been earned, what is close, and the eight for whole regions. */
export function Badges({ mine, name, canSignIn }: { mine: Passport | null; name: string | null; canSignIn: boolean }) {
  const { ready, member, passport } = usePassport(mine), badges = useMemo(() => badgesOf(passport), [passport]), [open, setOpen] = useState<string | null>(null), [sheet, setSheet] = useState<"all" | string | null>(null), [typed, setTyped] = useState("");
  const earned = badges.filter((b) => b.got), close = nearly(badges), called = name ? calledBy(name) : typed, person = passport.person ?? 1;
  const group = (list: Badge[]) => <ul className="mt-6 grid grid-cols-3 gap-x-3 gap-y-7 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-5">{list.map((b) => <li key={b.id}><Medal badge={b} open={() => setOpen(b.id)} /></li>)}</ul>;
  useEffect(() => {
    if (!ready) return;
    setTyped(cardName());
    const query = new URLSearchParams(location.search), asked = query.get("share") ?? query.get("open");
    if (!query.size) return;
    history.replaceState(null, "", "/safarnama/badges");
    const it = badges.find((b) => b.id === asked);
    if (query.has("open")) { if (it) setOpen(it.id); } else if (it?.got) setSheet(it.id); else if (earned.length) setSheet("all");
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const one = badges.find((b) => b.id === open), shared = badges.find((b) => b.id === sheet), waiting = badges.filter((b) => !b.got && !b.region).sort((a, b) => b.have / b.need - a.have / a.need);
  return (
    <Paper>
      <div className="mx-auto max-w-[76rem] px-4 pb-16 pt-8 sm:px-8 sm:pt-11">
        <Head level="h1" urdu="تمغے">Badges</Head>
        <div className="mt-6 grid items-center gap-x-12 gap-y-6 border-y-2 border-[#7d0c13]/70 py-6 md:grid-cols-[auto_1fr_auto]">
          <p className="flex items-end gap-3 text-[#7d0c13]"><span className="figure text-[clamp(6.5rem,26vw,10rem)]">{earned.length}</span><span className="pb-1"><Label className="text-[1rem]">Earned</Label><span className="mt-1 block text-[1.5rem] font-extrabold leading-none [font-stretch:125%]">of {badges.length}</span></span></p>
          {close
            ? <button type="button" onClick={() => setOpen(close.id)} className="group flex items-center gap-4 rounded-2xl text-left">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={badgeOf(close.id, false)} alt="" className="w-28 shrink-0 transition-[rotate] duration-500 group-hover:rotate-12 motion-reduce:transition-none" /><span><Label className="text-[0.9rem] text-[#7d0c13]">So close</Label><span className="mt-1 block text-[1.3rem] font-extrabold leading-tight">{needs(close)}</span><span className="link mt-1 inline-block">See what counts</span></span></button>
            : <p className="max-w-[28rem] text-[1.15rem] font-semibold leading-snug">{earned.length ? "Every badge comes from the places on your map. Nothing dangerous earns one." : "Badges come from the places on your map. Tick your first place and the first one is yours."}</p>}
          <button type="button" className="solid-button px-6 md:self-end" disabled={!earned.length} onClick={() => setSheet("all")}>Share my badges</button>
        </div>
        {earned.length > 0 && <section aria-labelledby="earned" className="pt-10"><Head id="earned" urdu="آپ کے تمغے">Yours</Head>{group(earned)}</section>}
        {waiting.length > 0 && <section aria-labelledby="waiting" className="pt-12"><Head id="waiting" urdu="ابھی باقی ہیں">Still to earn</Head>{group(waiting)}</section>}
        {badges.some((b) => b.region && !b.got) && <section aria-labelledby="whole" className="pt-12"><Head id="whole" urdu="پورے علاقے">Whole regions</Head><p className="mt-2 max-w-[34rem]">Paint every place of a region and the region is yours.</p>{group(badges.filter((b) => b.region && !b.got).sort((a, b) => b.have / b.need - a.have / a.need))}</section>}
        <p className="pt-10 text-[0.97rem]">Worked out from your places on {spots.length} spots of the map. <Link href="/safarnama" className="link">Open the map</Link></p>
      </div>
      {one && <Close key={one.id} badge={one} share={() => { setOpen(null); setSheet(one.id); }} close={() => setOpen(null)} />}
      {sheet && <ShareSheet what={shared ? "badge" : "badges"} name={shared ? `badge-${shared.id}` : "my-badges"} next={`/safarnama/badges?share=${shared ? shared.id : "all"}`} member={member} canSignIn={canSignIn} make={(size) => (shared ? badgeCard({ badge: shared, name: called, person }, size) : badgesCard({ badges, name: called, person }, size))} close={() => setSheet(null)} />}
    </Paper>
  );
}
