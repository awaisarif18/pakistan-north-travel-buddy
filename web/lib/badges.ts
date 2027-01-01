// The badges. Each is worked out from the places of a passport and never stored; only "a small car" is the owner's own word.
// No badge for anything dangerous: nothing for trekking alone, closed passes, speed or height records.
import { placesOf, regions, spots, type Passport, type Spot } from "./passport.ts";
import { seasonOf } from "./stamps.ts";

export type Badge = {
  id: string; name: string; /** What earned it, in a few words. */ words: string; /** How to earn it. */ how: string;
  have: number; need: number; got: boolean; /** What is missing, when that can be named. */ missing: string | null; /** Places that would help, nearest to being asked for. */ next: Spot[]; region?: string;
};
export const CLAIMED = ["alto"] as const;

const all = (test: (s: Spot) => boolean) => spots.filter(test);
const LAKES = all((s) => s.kind === "Lake"), PASSES = all((s) => s.kind === "Pass"), HIGH = all((s) => !!s.height && s.height >= 4000 && !s.seen && s.kind !== "Peak"), FAR = all((s) => !!s.far), TREKS = all((s) => s.kind === "Trek" || s.kind === "Base camp");
const named = (...slugs: string[]) => placesOf(slugs);
/** Where each of the three can be seen from, as the guide says. */
const GIANTS: [name: string, from: Spot[]][] = [["K2", named("concordia-and-k2-base-camp")], ["Nanga Parbat", named("fairy-meadows", "herligkoffer-base-camp")], ["Rakaposhi", named("rakaposhi", "rakaposhi-base-camp", "minapin")]];
/** "Poora" is the whole of it. */
const WHOLE: Record<string, string> = { "hunza-nagar": "Poora Hunza", "skardu-baltistan": "Poora Skardu", "astore-nanga-parbat": "Poora Astore", "gilgit-kohistan": "Poora Gilgit", "kaghan-neelum": "Poora Kaghan", "swat-kumrat": "Poora Swat", "chitral-kalash": "Poora Chitral", galliyat: "Saari Galliyat" };

export function badgesOf({ visits, claims }: Pick<Passport, "visits" | "claims">): Badge[] {
  const went = (s: Spot) => s.slug in visits, count = (list: Spot[]) => list.filter(went).length, rest = (list: Spot[]) => list.filter((s) => !went(s));
  const some = (id: string, name: string, list: Spot[], need: number, words: string, how: string): Badge => {
    const have = Math.min(need, count(list));
    return { id, name, words, how, have, need, got: have >= need, missing: null, next: rest(list).slice(0, 12) };
  };
  const giants = GIANTS.filter(([, from]) => from.some(went)), lacking = GIANTS.filter((g) => !giants.includes(g));
  const inSeason = (test: (s: Spot, when: string | null) => boolean) => Number(placesOf(Object.keys(visits)).some((s) => test(s, visits[s.slug] ?? null)));
  const blossom = inSeason((s, when) => s.region === "hunza-nagar" && seasonOf(when) === "blossom"), snow = inSeason((s, when) => s.kind !== "Pass" && seasonOf(when) === "frost"); // A pass is closed then.
  const single = (id: string, name: string, words: string, how: string, have: number, next: Spot[] = []): Badge => ({ id, name, words, how, have, need: 1, got: have > 0, missing: null, next });
  return [
    single("first", "First Stamp", "your first place", "Tick the first place you’ve been to.", Number(count(spots) > 0), named("hunza-valley", "naran", "murree")),
    some("lakes", "Jheel Collector", LAKES, 5, "5 lakes", "Reach five lakes."),
    some("chai", "Chai at 4,000", HIGH, 1, "a place above 4,000 m", "Reach any place at 4,000 m or higher."),
    some("bears", "Bear Country", named("deosai", "sheosar-lake"), 1, "reached Deosai", "Reach Deosai, where the brown bears live."),
    some("trek", "Bas 5 Minute Aur", TREKS, 1, "your first trek", "Finish a first trek, or reach a base camp."),
    some("signal", "Signal Nahi Hai", FAR, 3, "3 far-off villages", "Reach three villages at the end of their road."),
    single("alto", "Alto Zindabad", "did it in a small car", "Drive north in a small car. Only you know if you did.", Number(claims.includes("alto"))),
    some("passes", "Pass Master", PASSES, 3, "3 high passes", "Cross three passes."),
    some("bridge", "Bridge Walker", named("hussaini"), 1, "reached Hussaini", "Reach Hussaini and its bridge."),
    single("blossom", "Blossom Season", "Hunza in blossom", "Be in Hunza or Nagar in March or April, and put the month on your stamp.", blossom, placesOf(Object.keys(visits)).filter((s) => s.region === "hunza-nagar" && !visits[s.slug])),
    single("snow", "Barf Bari", "the north in winter", "Be anywhere but on a pass in December, January or February, and put the month on your stamp.", snow, placesOf(Object.keys(visits)).filter((s) => s.kind !== "Pass" && !visits[s.slug])),
    { id: "giants", name: "Three Giants", words: "K2, Nanga Parbat and Rakaposhi", how: "See all three: K2 from Concordia, Nanga Parbat from Fairy Meadows, Rakaposhi from Minapin.", have: giants.length, need: 3, got: giants.length === 3, missing: lacking.map(([name]) => name).join(" and ") || null, next: lacking.map(([, from]) => from[0]!) },
    some("fairy", "Fairy Tale", named("fairy-meadows"), 1, "reached Fairy Meadows", "Reach Fairy Meadows."),
    some("highway", "Top of the Highway", named("khunjerab-pass"), 1, "4,706 m, at Khunjerab", "Follow the Karakoram Highway to its top, Khunjerab Pass."),
    ...regions.map((r): Badge => {
      const list = all((s) => s.region === r.slug), left = rest(list);
      return { id: r.slug, name: WHOLE[r.slug]!, words: `all ${list.length} places`, how: `Paint every place of ${r.name}.`, have: list.length - left.length, need: list.length, got: !left.length, missing: left.length <= 3 ? left.map((s) => s.short).join(", ") || null : null, next: left.slice(0, 12), region: r.slug };
    }),
  ];
}

/** The badge that one more place would earn, if something has already been done for it. */
export const nearly = (badges: Badge[]) => badges.filter((b) => !b.got && b.need > 1 && b.need - b.have === 1).sort((a, b) => b.need - a.need || 0).find((b) => !b.region) ?? badges.find((b) => b.region && !b.got && b.need - b.have === 1) ?? null;
/** "Three Giants needs one more: K2." */
export const needs = (b: Badge) => `${b.name} needs one more${b.missing ? `: ${b.missing}` : b.id === "lakes" ? " lake" : b.id === "passes" ? " pass" : b.id === "signal" ? " village" : ""}.`;
/** Earned ones first in their own order, then those that are closest. */
export const sorted = (badges: Badge[]) => [...badges.filter((b) => b.got), ...badges.filter((b) => !b.got).sort((a, b) => b.have / b.need - a.have / a.need)];
