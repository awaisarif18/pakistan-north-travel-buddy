"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import art from "@/content/truck.json";
import { artOf } from "@/lib/cards/truck-card";
import { faceOf, friends, plateOf, SEATS, tripOf, underOf, type Crew, type Seat } from "@/lib/crew";
import { soundHorn } from "@/lib/horn";
import { isLatin, widthOf } from "@/lib/lettering";
import { personOf } from "@/lib/north-map";
import { spotOf } from "@/lib/passport";

/** A friend's face: their photo, or their painted traveler if there is none or it cannot be loaded. */
export function Face({ crew, seat, className = "" }: { crew: string; seat: Seat; className?: string }) {
  const photo = faceOf(crew, seat), [broken, setBroken] = useState<string | null>(null);
  /* eslint-disable-next-line @next/next/no-img-element */
  return <img src={photo && broken !== photo ? photo : personOf(seat.person)} alt="" onError={() => setBroken(photo)} className={className} />;
}

/**
 * The crew's truck, standing at the roadside. Empty windows can be tapped to sit there. When someone sits down the truck rocks on
 * its springs and its beads swing.
 */
export function CrewTruck({ crew, urdu, pick, children }: { crew: Crew; urdu: string; pick?: (seat: number) => void; children?: React.ReactNode }) {
  const spot = spotOf(crew.place)!, [rock, setRock] = useState(0), known = useRef(crew.seats.length), latin = isLatin(crew.name), board = crew.name.trim() || "Trip name"; // Only marked out in chalk until it has one.
  useEffect(() => { if (crew.seats.length > known.current) setRock((n) => n + 1); known.current = crew.seats.length; }, [crew.seats.length]);
  /* eslint-disable @next/next/no-img-element */
  return (
    <section aria-label={`${crew.name.trim() || "Your truck"}: ${friends(crew.seats.length)}`} className="crew-scene" data-night={crew.night || undefined}>
      <img src={crew.night ? art.dusk : art.scene} alt="" className="crew-road" />
      <div className="crew-words"><p className="text-[clamp(1rem,4.2vw,1.35rem)] font-semibold">{friends(crew.seats.length)}</p><h1 className="mt-1 text-[clamp(1.75rem,8vw,3.3rem)] font-black leading-[0.98] tracking-[-0.045em] [font-stretch:125%]">{tripOf(spot, crew.when)}</h1></div>
      <div className="crew-stand">
        <div key={rock} className={`crew-truck ${rock ? "crew-rock" : ""}`}>
          <div className="crew-view"><img key={spot.slug} src={artOf(spot.slug)} alt="" className="truck-painted" /></div>
          {Array.from({ length: SEATS }, (_, i) => { const seat = crew.seats.find((s) => s.seat === i + 1); return <div key={i} className="crew-window" style={{ "--i": i } as CSSProperties}>{seat ? <Face key={`${seat.person}${seat.face}`} crew={crew.id} seat={seat} className="truck-painted" /> : <i aria-hidden>+</i>}</div>; })}
          <img src={art.wide} alt="" className="crew-body" /><img src={art["wide-fringe"]} alt="" className="crew-beads" />
          <p className={`crew-crown truck-crown ${urdu}`} lang="ur" dir="rtl" aria-hidden>دیکھ مگر پیار سے</p>
          {crew.seats.map((s) => <span key={s.seat} className="crew-name" style={{ "--i": s.seat - 1 } as CSSProperties} aria-hidden>{s.name.split(" ")[0]}</span>)}
          <div className={`crew-board ${crew.name.trim() ? "" : "painted-outline"}`}><span className={`lettered ${latin ? "" : "lettered-urdu"}`} data-c={board} style={{ "--all": widthOf(board).toFixed(2) } as CSSProperties}>{board}</span><span className="crew-under">{underOf(crew)}</span></div>
          <p className="crew-plate" aria-hidden>{plateOf(spot, crew.when)}</p>
          {pick && Array.from({ length: SEATS }, (_, i) => i + 1).filter((n) => !crew.seats.some((s) => s.seat === n)).map((n) => <button key={n} type="button" aria-label={`Take window ${n}`} className="crew-pick" style={{ "--i": n - 1 } as CSSProperties} onClick={() => pick(n)} />)}
          <button type="button" aria-label="Sound the truck’s horn" title="Sound the horn" className="crew-horn" onClick={() => { if (soundHorn()) { setRock((n) => n + 1); } }}><img src={art.horn} alt="" /></button>
        </div>
      </div>
      {children}
    </section>
  );
  /* eslint-enable @next/next/no-img-element */
}
