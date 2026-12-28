import Link from "next/link";
import { AskBox } from "@/components/ask-box";
import { Example } from "@/components/example";
import { HeroRange } from "@/components/hero-range";
import { Months } from "@/components/months";
import { Drive } from "@/components/drive";
import { Scene } from "@/components/scene";
import { photosOf } from "@/lib/photos";
import { findPlace, places, regions, viewOf } from "@/lib/places";
import { monthsIn } from "@/lib/season";
import road from "@/content/road.json";

// The highway carousel, in the order of the road. Each stop: the photo's place, what to call it, the town whose km it uses, and what the guide says.
const STOPS: [photo: string, name: string, town: string, words: string][] = [
  ["islamabad", "Islamabad", "Islamabad", "The road starts here. Hunza is about two days of driving away."],
  ["chilas", "Chilas", "Chilas", "The summer road over Babusar Pass comes down to join the highway here."],
  ["fairy-meadows", "Fairy Meadows", "Raikot Bridge", "Leave the highway at Raikot Bridge: a 4x4 jeep, then two to three hours on foot, for this view of Nanga Parbat."],
  ["gilgit", "Gilgit", "Gilgit", "Where the Hunza, Skardu, Naltar and Astore roads meet. Fill up, get cash, carry on."],
  ["rakaposhi", "Rakaposhi", "Minapin", "Turn off for Minapin, where the walk to its base camp begins."],
  ["hunza-valley", "Hunza", "Hunza", "Two old forts, Altit and Baltit, and guesthouses from simple to comfortable."],
  ["attabad-lake", "Attabad Lake", "Attabad Lake", "Between Hunza and Gulmit, the highway meets this long blue lake."],
  ["passu", "Passu", "Passu", "The start for Patundas Meadows, and for the jeep road to Shimshal."],
  ["sost", "Sost", "Sost", "The last Pakistani town before the border, and the last fuel. Fill up completely."],
  ["khunjerab-pass", "Khunjerab Pass", "Khunjerab Pass", "The border with China, and the top of the road."],
];

// One place stands for each region; its picture is the region's picture.
const FACE: Record<string, string> = {
  "hunza-nagar": "rush-lake", "skardu-baltistan": "concordia-and-k2-base-camp", "astore-nanga-parbat": "rama-meadows", "gilgit-kohistan": "naltar-valley",
  "kaghan-neelum": "siri-paye", "swat-kumrat": "mahodand-lake", "chitral-kalash": "chitral", galliyat: "miranjani",
};

export default function Page() {
  const stops = STOPS.flatMap(([photo, name, town, words]) => {
    const found = photosOf(photo)[0], at = road.towns.find((t) => t.name === town);
    return found && at ? [{ name, km: at.km, words, href: findPlace(photo) ? `/places/${photo}` : null, photo: found }] : [];
  });
  const seasonal = places.filter((p) => p.pin && viewOf(p.slug)).map((p) => ({ slug: p.slug, name: p.name, kind: p.kind, season: p.season!, months: monthsIn(p.season) })).filter((p) => p.months.length);
  const face = (region: string) => (viewOf(FACE[region] ?? "") ? FACE[region]! : places.find((p) => p.region === region && viewOf(p.slug))!.slug);
  return (
    <>
      <HeroRange>
        <div className="absolute inset-x-0 top-0 mx-auto max-w-[80rem] px-5 pt-[clamp(5.5rem,13svh,9rem)] text-white sm:px-8">
          <h1 className="display arrive max-w-[13ch] text-[clamp(2.7rem,7.4vw,5.9rem)]">Know the north before you go</h1>
          <p className="arrive mt-5 max-w-[33em] text-lg font-medium [animation-delay:90ms] sm:text-xl">Ask about roads, seasons, treks and stays in Pakistan’s mountains, or get a trip planned day by day.</p>
          <div className="arrive mt-7 max-w-[40rem] [animation-delay:180ms]"><AskBox placeholder="When does Babusar Pass open?" /></div>
          <p className="arrive mt-3 [animation-delay:240ms]"><Link href="/trips" className="inline-block rounded-xl bg-night-deep/60 px-4 py-2.5 font-semibold hover:bg-night-deep">Plan a trip instead</Link></p>
        </div>
      </HeroRange>

      <Drive stops={stops} />
      <Example />

      <section className="mx-auto max-w-[80rem] px-5 py-20 sm:px-8 sm:py-28">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <h2 className="display max-w-[15ch] text-[clamp(2rem,4.6vw,3.5rem)]">Eight regions, eight different trips</h2>
          <p className="max-w-[26em] text-muted">Each place has its own page: how to get there, when to go and what to watch for.</p>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {regions.map((r, i) => (
            <li key={r.slug} className={i === 0 || i === 7 ? "lg:col-span-4" : i === 1 || i === 6 ? "lg:col-span-2" : "lg:col-span-3 xl:nth-[n]:col-span-3"}>
              <Link href={`/places#${r.slug}`} className="group block">
                <Scene slug={face(r.slug)} small={i !== 0 && i !== 7} className="h-64 rounded-2xl sm:h-72 lg:h-80">
                  <span className="absolute inset-0 bg-linear-to-b from-night-deep/65 to-transparent to-60%" />
                  <span className="display absolute left-5 top-5 max-w-[9ch] text-[1.7rem] text-white decoration-glow decoration-4 underline-offset-[0.2em] group-hover:underline">{r.name}</span>
                </Scene>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Months places={seasonal} />

      <section className="view h-[34rem]">
        <div className="view-frame" style={{ "--ratio": 2 } as React.CSSProperties}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/views/babusar-pass.webp" alt="" loading="lazy" width={1600} height={800} />
        </div>
        <div className="absolute inset-x-0 top-0 mx-auto max-w-[80rem] px-5 pt-16 text-white sm:px-8 sm:pt-20">
          <h2 className="display max-w-[16ch] text-[clamp(2rem,4.6vw,3.5rem)]">Ask it the thing you’re unsure about</h2>
          <div className="mt-8 max-w-[40rem]"><AskBox placeholder="Can I take a small car to Skardu in March?" /></div>
        </div>
      </section>
    </>
  );
}
