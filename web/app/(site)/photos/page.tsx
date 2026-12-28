import type { Metadata } from "next";
import Link from "next/link";
import { Credit } from "@/components/photo";
import { allPhotos } from "@/lib/photos";
import { findPlace } from "@/lib/places";

export const metadata: Metadata = { robots: { index: false }, title: "Photo credits", description: "The photographers whose pictures of Pakistan’s north appear on this site, with the licence of each photo.", alternates: { canonical: "/photos" } };

export default function Page() {
  return (
    <div className="mx-auto max-w-[80rem] px-5 pb-24 pt-12 sm:px-8 sm:pt-16">
      <h1 className="display text-[clamp(2.4rem,6vw,4rem)]">Photo credits</h1>
      <p className="mt-4 max-w-[38em] text-lg text-muted">These photographers shared their work on Wikimedia Commons for others to use. We made the photos smaller and cropped some of them to fit. Each stays under its own licence.</p>
      <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-4 lg:grid-cols-5">
        {Object.entries(allPhotos).flatMap(([slug, photos]) => photos.map((photo) => (
          <li key={photo.file}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/photos/${photo.file}-small.webp`} alt={photo.alt} width={560} height={373} loading="lazy" className="aspect-[3/2] w-full rounded-xl object-cover" />
            <p className="mt-2 font-bold leading-tight">{findPlace(slug) ? <Link href={`/places/${slug}`} className="hover:underline">{findPlace(slug)!.name}</Link> : photo.alt}</p>
            <p className="text-[0.88rem] text-muted"><Credit photo={photo} /></p>
          </li>
        )))}
      </ul>
    </div>
  );
}
