import Link from "next/link";
import { regions } from "@/lib/places";
import { Mark } from "./header";
import { Maker } from "./maker";

export function Footer() {
  return (
    <footer className="bg-night-deep text-white">
      <div className="mx-auto grid max-w-[80rem] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <Mark className="h-9" />
          <p className="mt-4 text-white/80">A guide to Pakistan’s mountain north. Roads close without warning and prices change, so confirm locally before you set off.</p>
        </div>
        <nav aria-label="Regions"><h2 className="font-bold">Regions</h2><ul className="mt-2 space-y-1.5 text-white/80">{regions.map((r) => <li key={r.slug}><Link className="hover:text-white hover:underline" href={`/places#${r.slug}`}>{r.name}</Link></li>)}</ul></nav>
        <nav aria-label="Site"><h2 className="font-bold">North Tours</h2><ul className="mt-2 space-y-1.5 text-white/80">
          {[["/ask", "Ask a question"], ["/trips", "Plan a trip"], ["/safarnama", "Your passport"], ["/places", "All places"], ["/account", "Your account"], ["/privacy", "Privacy"], ["/photos", "Photo credits"]].map(([href, label]) => <li key={href}><Link className="hover:text-white hover:underline" href={href!}>{label}</Link></li>)}
        </ul></nav>
      </div>
      <Maker />
      <p className="mx-auto max-w-[80rem] px-5 pb-8 text-[0.88rem] text-white/65 sm:px-8">Mountain views drawn from <a className="underline" href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles</a> heights. They show the real shape of the land; the colours are ours. Map data © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors.</p>
    </footer>
  );
}
