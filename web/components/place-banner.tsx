import Link from "next/link";
import { lookUp } from "@/lib/lookup";
import { pictured, Scene } from "./scene";

/** The place an answer is about, as its photo or its own skyline. Nothing when we have no picture of it. */
export function PlaceBanner({ name }: { name: string | undefined }) {
  const found = lookUp(name);
  if (!found || !(found.drawn || pictured(found.slug))) return null;
  return (
    <Link href={`/places/${found.slug}`} className="group block">
      <Scene slug={found.slug} className="h-44 rounded-2xl sm:h-52">
        <div className="absolute inset-0 bg-linear-to-b from-night-deep/45 to-transparent to-55%" />
        <span className="display absolute left-5 top-4 text-[1.5rem] text-white">{name}</span>
        <span className="absolute right-3 top-3.5 rounded-lg bg-night-deep/55 px-3 py-1.5 text-[0.92rem] font-semibold leading-none text-white group-hover:bg-night-deep">About this place</span>
      </Scene>
    </Link>
  );
}
