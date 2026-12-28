import type { Metadata } from "next";
import { PlaceList } from "@/components/place-list";
import { places, regions, viewOf } from "@/lib/places";
import { monthsIn } from "@/lib/season";

export const metadata: Metadata = { robots: { index: false }, title: "Places", description: `${places.length} valleys, lakes, passes, treks and towns in Pakistan’s north: how to get there, when to go and what to watch for.`, alternates: { canonical: "/places" } };

export default function Page() {
  const rows = places.map((p) => ({ slug: p.slug, name: p.name, kind: p.kind, region: p.region, height: p.height, months: monthsIn(p.season), view: !!viewOf(p.slug) }));
  return (
    <div className="mx-auto max-w-[80rem] px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
      <h1 className="display text-[clamp(2.4rem,6vw,4.4rem)]">Places</h1>
      <p className="mt-4 max-w-[36em] text-lg text-muted">{places.length} valleys, lakes, passes, treks and towns, with how to get there, when to go and what to watch for.</p>
      <PlaceList places={rows} regions={regions} />
    </div>
  );
}
