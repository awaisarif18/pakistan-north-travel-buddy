// What is painted on the truck: the landing page, the sign-up pages and the drive after joining all use the same one.
import type { Painting } from "@/components/truck";
import { photosOf } from "./photos";
import { findPlace } from "./places";

// The owner's own photo comes first; it is on the truck only.
const RATTI_GALI: Painting = {
  slug: "ratti-gali-lake", name: "Ratti Gali Lake", ask: "How do I get to Ratti Gali Lake?", file: "/truck/ratti-gali",
  photo: { width: 1600, height: 901, focus: 62, artist: "Awais Arif", alt: "Ratti Gali Lake under low cloud, its cliffs and snow mirrored in the water" },
};
const PAINTINGS: [slug: string, ask: string][] = [
  ["mahodand-lake", "How do I get to Mahodand Lake?"], ["attabad-lake", "What is there to do at Attabad Lake?"], ["fairy-meadows", "How hard is the walk to Fairy Meadows?"],
  ["passu", "Where can I stay in Passu?"], ["deosai", "Do I need a jeep for Deosai?"],
];
export const paintings = [RATTI_GALI, ...PAINTINGS.map(([slug, ask]): Painting => { const photo = photosOf(slug)[0]!; return { slug, ask, name: findPlace(slug)!.name, file: `/photos/${photo.file}`, photo }; })];
