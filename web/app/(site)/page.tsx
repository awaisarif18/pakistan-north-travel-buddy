import Link from "next/link";
import localFont from "next/font/local";
import { Example } from "@/components/example";
import { Journey, type Camp } from "@/components/journey";
import type { Painting } from "@/components/truck";
import { photosOf } from "@/lib/photos";
import { findPlace } from "@/lib/places";
import { monthsIn } from "@/lib/season";
import type { Wish, Wishes } from "@/lib/wishes";
import road from "@/content/road.json";

// Noto Nastaliq Urdu (SIL Open Font License), cut down to the letters painted on the truck.
const nastaliq = localFont({ src: "../fonts/nastaliq-truck.woff2", weight: "700", display: "block" });

// The owner's own photo comes first; it is on the truck only.
const RATTI_GALI: Painting = {
  slug: "ratti-gali-lake", name: "Ratti Gali Lake", ask: "How do I get to Ratti Gali Lake?", file: "/truck/ratti-gali",
  photo: { width: 1600, height: 901, focus: 62, artist: "Awais Arif", alt: "Ratti Gali Lake under low cloud, its cliffs and snow mirrored in the water" },
};
const PAINTINGS: [slug: string, ask: string][] = [
  ["mahodand-lake", "How do I get to Mahodand Lake?"], ["attabad-lake", "What is there to do at Attabad Lake?"], ["fairy-meadows", "How hard is the walk to Fairy Meadows?"],
  ["passu", "Where can I stay in Passu?"], ["deosai", "Do I need a jeep for Deosai?"],
];

const onRoad = (town: string) => road.towns.find((t) => t.name === town)!.height;
const heightOf = (slug: string) => findPlace(slug)!.height!;
// The climb, in order of height. Which photo, and what the guide says there.
const CAMPS: [slug: string, photo: number, name: string, metres: number, words: string, ask: string][] = [
  ["islamabad", 0, "Islamabad", onRoad("Islamabad"), "The road starts here. Hunza is about two days of driving away.", "How do I get to Hunza by bus?"],
  ["chilas", 0, "Chilas", heightOf("chilas"), "The summer road over Babusar Pass comes down to join the Karakoram Highway here.", "Where do I stop between Islamabad and Hunza?"],
  ["hunza-valley", 1, "Hunza", onRoad("Hunza"), "Two old forts, Altit and Baltit, and guesthouses from simple to comfortable.", "Where should I stay in Hunza?"],
  ["fairy-meadows", 0, "Fairy Meadows", heightOf("fairy-meadows"), "A 4x4 jeep, then two to three hours on foot, for this view of Nanga Parbat.", "How hard is the walk to Fairy Meadows?"],
  ["babusar-pass", 0, "Babusar Pass", heightOf("babusar-pass"), "Open from May to October. The first snow closes it.", "When does Babusar Pass open?"],
  ["khunjerab-pass", 0, "Khunjerab Pass", onRoad("Khunjerab Pass"), "The border with China, and the top of the Karakoram Highway. The truck stops here; from now on you walk.", "Can I visit Khunjerab in one day?"],
  ["gondogoro-la", 0, "Gondogoro La", heightOf("gondogoro-la"), "The highest point of the K2 trek, crossed on foot on the way down to Hushe.", "How hard is the K2 base camp trek?"],
  ["concordia-and-k2-base-camp", 0, "K2", 8611, `The highest mountain in Pakistan. You see it like this from Concordia, at ${heightOf("concordia-and-k2-base-camp").toLocaleString("en")} m.`, "How many days do I need to see K2?"],
];

// What someone might want to see. The days are ours: the guide's time for the place plus the drive from Islamabad and back.
const WISHES: Record<string, [slug: string, days: number, words: string, name?: string, picture?: string][]> = {
  "a lake": [
    ["kaghan-valley", 3, "Beside the road in the upper Kaghan Valley, on the way to Babusar Pass.", "Lulusar Lake"],
    ["maheen-lake", 5, "A walk that suits beginners, past two alpine lakes, from the Naran side."],
    ["deosai", 7, "High on the Deosai plateau, at 4,250 m. The road there is for jeeps only.", "Sheosar Lake", "sheosar-lake"],
    ["rush-lake", 10, "Reported to be Pakistan’s highest lake. You cross two glaciers on foot to reach it."],
  ],
  "green meadows": [
    ["gittidas-meadows", 3, "Between Lulusar Lake and Babusar Top. Herders camp here with their animals in summer."],
    ["qaqlasht-meadows", 5, "A wide green plateau near Booni in Chitral, facing the Hindu Kush."],
    ["deosai", 7, "A plateau at 3,895 m with wildflowers, golden eagles and brown bears."],
    ["patundas-meadows", 7, "Three days on foot, for a view of more than 16 peaks over 7,000 m."],
  ],
  "a glacier": [
    ["batura-glacier", 7, "One of the longest glaciers outside the polar regions, reached from Borith Lake."],
    ["rakaposhi-base-camp", 7, "Two days up and one down from Minapin, to 4,150 m at the edge of the ice."],
    ["chogo-lungma-glacier", 7, "Ice caves in a 44 km glacier. December to February, when the ice is most stable."],
  ],
  "a high pass": [
    ["babusar-pass", 3, "4,173 m, on the summer road from Naran to Chilas. Cross it in daylight."],
    ["shimshal-pass", 10, "4,735 m, on foot from the last village of the Shimshal road."],
  ],
  "a giant peak": [
    ["rakaposhi", 7, "The easiest real high-altitude trek in the region takes you to its base camp."],
    ["diran-peak", 7, "A 7,226 m pyramid just east of Rakaposhi. The same walk from Minapin brings you close."],
    ["masherbrum-base-camp", 10, "A 7,821 m granite wall, two nights on foot from Hushe."],
  ],
  "a far-off village": [
    ["shimshal", 7, "The highest village in Hunza, at the end of a rough jeep road from Passu."],
    ["chapursan-valley", 7, "Wakhi villages and a shrine, about four hours by jeep from Sost."],
    ["arandu", 7, "Four hours by jeep from Skardu, and the way in to the ice caves of Chogo Lungma."],
  ],
  "a festival": [["hunza-valley", 5, "Nowruz on 21 to 23 March, with polo and folk dances. Ginani, the wheat harvest, in late June or early July.", "Hunza"]],
};

export default function Page() {
  const paintings = [RATTI_GALI, ...PAINTINGS.map(([slug, ask]): Painting => { const photo = photosOf(slug)[0]!; return { slug, ask, name: findPlace(slug)!.name, file: `/photos/${photo.file}`, photo }; })];
  const camps: Camp[] = CAMPS.map(([slug, which, name, m, words, ask]) => ({ name, m, words, ask, href: findPlace(slug) ? `/places/${slug}` : null, photo: photosOf(slug)[which]! }));
  const wish = ([slug, days, words, name, from = slug]: (typeof WISHES)[string][number]): Wish => {
    const place = findPlace(slug)!, photo = photosOf(from)[0], months = monthsIn(place.season);
    if (!months.length) throw new Error(`The guide gives no months for ${slug}.`); // Stops the build, not the visitor.
    return {
      slug, days, words, name: name ?? place.name, to: place.name, months, picture: photo ? `/photos/${photo.file}.webp` : `/views/${slug}.webp`, focus: photo?.focus ?? 60,
      credit: photo ? { text: `Photo: ${photo.artist}, ${photo.licence}`, href: photo.page } : { text: "Drawn from the real shape of the land", href: "https://registry.opendata.aws/terrain-tiles/" },
    };
  };
  const wishes: Wishes = Object.fromEntries(Object.entries(WISHES).map(([name, list]) => [name, list.map(wish)]));
  const snow = photosOf("ishkoman-valley")[1]!;
  return (
    <>
      <Journey paintings={paintings} urdu={nastaliq.className} camps={camps} wishes={wishes} winter={{ picture: `/photos/${snow.file}.webp`, focus: snow.focus }}><Example /></Journey>
      <p className="mx-auto max-w-[80rem] px-5 pb-16 pt-10 text-center text-lg sm:px-8"><Link href="/places" className="link">Look through all the places, region by region</Link></p>
    </>
  );
}
