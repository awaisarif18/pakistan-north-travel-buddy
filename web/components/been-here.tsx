"use client";
import Link from "next/link";
import { toggle, usePassport } from "@/lib/passport-store";
import type { Spot } from "@/lib/passport";
import { Stamp } from "./north-map";

/** On a place's own page: one tap paints it on someone's map. */
export function BeenHere({ spot }: { spot: Spot }) {
  const { ready, passport, failed } = usePassport(), on = spot.slug in passport.visits;
  return (
    <div className="card flex items-center gap-4 p-5">
      <Stamp key={String(on)} spot={spot} pencil={!on} className={`size-24 shrink-0 ${on ? "stamp-down" : ""}`} />
      <div className="min-w-0 flex-1">
        <button type="button" aria-pressed={on} disabled={!ready} className={`${on ? "quiet-button" : "solid-button"} w-full justify-center px-3`} onClick={() => toggle(spot.slug)}>{on ? "Undo" : spot.seen ? "I’ve seen it" : "I’ve been here"}</button>
        <p className="mt-2 text-[0.95rem] leading-snug" aria-live="polite">{failed && !ready ? "Your passport could not be loaded." : on ? <>Painted on <Link href="/safarnama" className="link">your map</Link>.</> : <>Paints it on <Link href="/safarnama" className="link">your map</Link>. Old trips count.</>}</p>
      </div>
    </div>
  );
}
