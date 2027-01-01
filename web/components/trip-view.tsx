"use client";
import Link from "next/link";
import { artOf } from "@/lib/cards/truck-card";
import { spotOf } from "@/lib/passport";
import { photoAt, type TripPage } from "@/lib/trip-page";
import { Head, Paper } from "./passport-parts";
import { Stamp } from "./stamp";
import { TripSheet } from "./trip-sheet";

/** A trip page as friends see it: the page, and each photo large with its place. */
export function TripView({ page, address }: { page: TripPage; address: string }) {
  const items = page.items.map((i) => ({ ...i, src: i.photo ? photoAt(address, i) : artOf(i.place) }));
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-stretch">
      <div className="desk"><div className="memo-desk lg:sticky lg:top-0"><TripSheet page={{ ...page, items }} /></div></div>
      <Paper>
        <div className="mx-auto max-w-[36rem] px-4 pb-16 pt-7 sm:px-8 sm:pt-10">
          {page.owner && <p className="mb-7 rounded-xl bg-white/80 px-4 py-3 font-semibold">This is what your friends see. <Link href={`/safarnama/trip/${page.id}`} className="link">Change your page</Link></p>}
          <Head urdu="مقامات">{items.length === 1 ? "Where it was" : "Where they were"}</Head>
          <ol className="mt-5 space-y-10">{items.map((i, n) => { const s = spotOf(i.place)!; return (
            <li key={i.id} id={`photo-${n + 1}`} className="scroll-mt-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={i.src} alt={i.photo ? i.caption || s.name : `Our painting of ${s.name}`} loading={n ? "lazy" : undefined} className="aspect-[5/4] w-full rounded-xl bg-[#e9dfc6] object-cover shadow-lift" />
              <div className="mt-3 flex items-start gap-4"><Stamp spot={s} when={page.when} small className="size-20 shrink-0" /><div className="min-w-0 pt-1">{i.caption && <p className="text-[1.25rem] font-extrabold leading-tight">{i.caption}</p>}<p className="mt-1 leading-snug"><Link href={`/places/${s.slug}`} className="link">{s.name}</Link>{s.height ? `, ${s.height.toLocaleString("en")} m` : ""}</p><p className="text-[0.95rem] text-[#5b5548]">{s.line}</p></div></div>
            </li>
          ); })}</ol>
          <div className="mt-12 border-t-2 border-dashed border-[#b9a77c] pt-6"><p className="display text-[1.5rem]">Been north yourself?</p><p className="mt-2">Put three of your photos on a page like this, or paint every place you know on a map.</p><p className="mt-4 grid gap-2.5 sm:grid-cols-2"><Link href="/safarnama/trip" className="solid-button">Make your page</Link><Link href="/safarnama" className="quiet-button justify-center">Start your map</Link></p></div>
        </div>
      </Paper>
    </div>
  );
}
