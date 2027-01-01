import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AskBox } from "@/components/ask-box";
import { BeenHere } from "@/components/been-here";
import { PlaceMap } from "@/components/place-map";
import { Photo } from "@/components/photo";
import { Scene } from "@/components/scene";
import { View } from "@/components/view";
import { findPlace, nearby, places, regionName, viewOf } from "@/lib/places";
import { spotOf } from "@/lib/passport";
import { photosOf } from "@/lib/photos";
import { units } from "@/lib/text";

export const dynamicParams = false; // Every place is built ahead; any other address is not found.
export const generateStaticParams = () => places.map((p) => ({ slug: p.slug }));
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const place = findPlace((await params).slug);
  if (!place) return {};
  const lead = units(place.lead), description = lead.length > 158 ? `${lead.slice(0, 155).replace(/\s+\S*$/, "")}…` : lead;
  return { robots: { index: false }, title: `${place.name}: how to get there and when to go`, description, alternates: { canonical: `/places/${place.slug}` }, openGraph: { title: place.name, description, images: viewOf(place.slug) ? [`/views/${place.slug}.webp`] : ["/views/share.jpg"] } };
}

const SECTIONS = [["getting_there", "Getting there"], ["visit", "What you’ll see and do"], ["stay", "Staying, food and fuel"], ["tips", "Before you go"]] as const;

export default async function Page({ params }: Props) {
  const place = findPlace((await params).slug);
  if (!place) notFound();
  const drawn = viewOf(place.slug), photos = photosOf(place.slug), near = nearby(place), region = regionName(place.region);
  const facts = [["Height", place.height && `About ${place.height.toLocaleString("en")} m`], ["Best time", place.season], ["Time needed", place.duration], ["Difficulty", place.difficulty], ["Road ends at", place.road_head]].filter((f): f is [string, string] => !!f[1]);
  const long = place.name.length > 18, spot = spotOf(place.slug);
  return (
    <article>
      <header data-sky className="relative">
        {drawn
          ? <View slug={place.slug} peaks={drawn.peaks} sky={drawn.light} eager alt={`${drawn.words}, drawn from terrain heights`} className="h-[min(78svh,46rem)] min-h-[30rem]" />
          : photos[0]
            ? <Scene slug={place.slug} className="h-[min(70svh,42rem)] min-h-[28rem]"><div className="absolute inset-0 bg-linear-to-b from-night-deep/75 via-night-deep/25 to-transparent to-75%" /></Scene>
            : <div className="h-[24rem] bg-linear-to-b from-[#28476f] via-[#8d9bb8] to-[#fde0c2]" />}
        <div className="absolute inset-x-0 top-0 mx-auto max-w-[80rem] px-5 pt-24 text-white sm:px-8 sm:pt-28">
          <h1 className={`display max-w-[14ch] ${long ? "text-[clamp(2.3rem,6.4vw,5rem)]" : "text-[clamp(2.7rem,8.5vw,6.8rem)]"}`}>{place.name}</h1>
          <p className="mt-4 text-lg font-semibold"><Link href={`/places#${place.region}`} className="hover:underline">{place.kind} in {region}</Link></p>
        </div>
        {drawn && <p className="absolute bottom-3 right-4 max-w-[calc(100%-2rem)] rounded-md bg-night-deep/60 px-2.5 py-1 text-[0.85rem] font-medium text-white sm:right-6">{drawn.words}</p>}
      </header>
      {facts.length > 0 && (
        <dl className="bg-night text-white"><div className="mx-auto flex max-w-[80rem] flex-wrap gap-x-14 gap-y-5 px-5 py-7 sm:px-8">
          {facts.map(([label, value]) => <div key={label} className="max-w-[17rem]"><dt className="text-[0.95rem] text-white/70">{label}</dt><dd className="text-xl font-bold leading-snug">{units(value)}</dd></div>)}
        </div></dl>
      )}
      {photos.length > 0 && (
        <section aria-label={`Photos of ${place.name}`} className={`mx-auto grid max-w-[80rem] items-start gap-5 px-5 pt-12 sm:px-8 lg:pt-16 ${photos.length > 1 ? "md:grid-cols-[1.55fr_1fr]" : ""}`}>
          <Photo photo={photos[0]!} className={photos.length > 1 ? "" : "max-w-[60rem]"} />
          {photos.length > 1 && <div className="space-y-5">{photos.slice(1).map((p) => <Photo key={p.file} photo={p} />)}</div>}
        </section>
      )}
      <div className="mx-auto grid max-w-[80rem] grid-cols-1 gap-x-16 gap-y-12 px-5 py-14 sm:px-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:py-20">
        <div className="max-w-[42rem]">
          <p className="text-[1.35rem] font-medium leading-[1.5]">{units(place.lead)}</p>
          {SECTIONS.map(([field, title]) => place[field] && (
            <section key={field} className="mt-11"><h2 className="display text-[1.7rem]">{title}</h2><p className="mt-3.5 text-lg">{units(place[field]!)}</p></section>
          ))}
          <p className="mt-12 border-t border-line pt-5 text-[0.95rem] text-muted">
            From {place.field_notes ? "our field notes" : `our guide to the north, ${place.pages.length === 1 ? "page" : "pages"} ${place.pages.join(", ")}`}. Roads, weather and permits change, so confirm locally before you travel.
          </p>
        </div>
        <aside className="space-y-6 lg:sticky lg:top-6 lg:self-start" aria-label={`Plan for ${place.name}`}>
          {spot && <BeenHere spot={spot} />}
          {place.pin && <PlaceMap pin={place.pin} name={place.name} />}
          <div className="card space-y-4 p-6">
            <h2 className="text-xl font-bold">Ask about {place.name}</h2>
            <AskPlace name={place.name} />
            <Link href={`/trips?destination=${encodeURIComponent(place.name)}`} className="quiet-button w-full justify-center">Plan a trip here</Link>
          </div>
        </aside>
      </div>
      {near.length > 0 && (
        <section className="bg-ice"><div className="mx-auto max-w-[80rem] px-5 py-16 sm:px-8">
          <h2 className="display text-[clamp(1.6rem,3.2vw,2.4rem)]">Close by</h2>
          <p className="mt-2 text-muted">Distances are in a straight line. By road or on foot it is further.</p>
          <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3">
            {near.map(({ place: p, km }) => <li key={p.slug}><Link href={`/places/${p.slug}`} className="group block"><Scene slug={p.slug} small className="aspect-[2/1] rounded-xl" /><span className="mt-2.5 block text-lg font-bold leading-tight group-hover:underline">{p.name}</span><span className="text-[0.95rem] text-muted">{p.kind}, {km < 10 ? km.toFixed(1) : Math.round(km)} km away</span></Link></li>)}
          </ul>
        </div></section>
      )}
    </article>
  );
}

const AskPlace = ({ name }: { name: string }) => <div className="-mx-1 rounded-2xl border border-line"><AskBox about={name} placeholder="Is it open in May?" /></div>;
