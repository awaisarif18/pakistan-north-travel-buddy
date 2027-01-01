// The passport of the north: what someone has painted, and what follows from it. Everything here is worked out from their places.
import content from "../content/passport.json" with { type: "json" };

export type Spot = {
  slug: string; name: string; short: string; code: string; line: string; kind: string; region: string; height: number | null;
  x: number; y: number; lat: number; lon: number; wide: number; shape: string; ink: Ink; tilt: number; seen?: boolean;
};
export type Ink = "blue" | "red" | "green" | "violet" | "brown";
/** `visits`: place and when, if they said. `wishes`: year and up to five places. `person`: one of the painted travelers. */
export type Passport = { visits: Record<string, string | null>; wishes: Record<string, string[]>; person: number | null };

export const spots = content.places as Spot[];
export const regions: { slug: string; name: string; colour: string }[] = content.regions;
export const FIRST: string[] = content.first; // The best-known ones, for a first tick.
export const MOST_WISHES = 5;
export const EMPTY: Passport = { visits: {}, wishes: {}, person: null };
const bySlug = new Map(spots.map((s) => [s.slug, s]));
export const spotOf = (slug: string) => bySlug.get(slug);
/** The places of a passport in the order they were ticked. One that is no longer on the map is left out. */
export const placesOf = (slugs: string[]) => slugs.flatMap((s) => bySlug.get(s) ?? []);

export const RANKS: { from: number; name: string; words: string }[] = [
  { from: 1, name: "Musafir", words: "A traveler" }, { from: 10, name: "Sayyah", words: "An explorer" }, { from: 25, name: "Koh Paima", words: "One who measures mountains" },
  { from: 50, name: "Ustad", words: "A master" }, { from: 100, name: "Shehenshah-e-Shumal", words: "Emperor of the North" },
];
/** Where someone stands: their rank (0 for none yet), the next one, how many places are missing and how far they have come towards it. */
export function rankOf(count: number) {
  const at = RANKS.findLastIndex((r) => count >= r.from), rank = RANKS[at] ?? null, next = RANKS[at + 1] ?? null, from = rank?.from ?? 0;
  return { number: at + 1, rank, next, missing: next ? next.from - count : 0, part: next ? (count - from) / (next.from - from) : 1 };
}

export const progress = (visits: Passport["visits"]) => regions.map((region) => {
  const all = spots.filter((s) => s.region === region.slug), done = all.filter((s) => s.slug in visits).length;
  return { ...region, done, all: all.length, part: done / all.length };
});

export const kmBetween = (a: Spot, b: Spot) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;

/** The nearest thing to be proud of: a region with three places or fewer to go, or else a place next door to one they know. */
export function soClose(visits: Passport["visits"]): { kind: "region"; region: string; missing: Spot[] } | { kind: "next"; from: Spot; to: Spot; km: number } | null {
  const near = progress(visits).filter((r) => r.done && r.all - r.done && r.all - r.done <= 3).sort((a, b) => a.all - a.done - (b.all - b.done))[0];
  if (near) return { kind: "region", region: near.name, missing: spots.filter((s) => s.region === near.slug && !(s.slug in visits)) };
  let best: { kind: "next"; from: Spot; to: Spot; km: number } | null = null;
  const known = placesOf(Object.keys(visits));
  for (const to of spots) {
    if (to.slug in visits || to.seen) continue;
    for (const from of known) {
      const km = kmBetween(from, to);
      if (km > 1.5 && (!best || km < best.km)) best = { kind: "next", from, to, km };
    }
  }
  return best;
}

/** The highest place someone reached. A mountain they only looked at does not count. */
export const highest = (visits: Passport["visits"]) => placesOf(Object.keys(visits)).filter((s) => s.height && !s.seen).sort((a, b) => b.height! - a.height!)[0] ?? null;

/** What a browser kept for a guest, brought into an account: nothing of either is lost. */
export function merge(kept: Passport, mine: Passport): { add: Passport["visits"]; wishes: Passport["wishes"]; person: number | null } | null {
  const add = Object.fromEntries(Object.entries(kept.visits).filter(([slug, when]) => !(slug in mine.visits) || (when && !mine.visits[slug])));
  const wishes = Object.fromEntries(Object.entries(kept.wishes).flatMap(([year, places]) => {
    const both = [...new Set([...(mine.wishes[year] ?? []), ...places])].slice(0, MOST_WISHES);
    return both.length > (mine.wishes[year]?.length ?? 0) ? [[year, both]] : [];
  }));
  const person = mine.person ? null : kept.person;
  return Object.keys(add).length || Object.keys(wishes).length || person ? { add, wishes, person } : null;
}

/** A passport from a place that cannot be trusted to be whole, such as this browser's storage. */
export function tidy(value: unknown): Passport {
  const v = (value ?? {}) as Partial<Passport>, object = (o: unknown) => (o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o) : []);
  return {
    visits: Object.fromEntries(object(v.visits).filter(([slug]) => bySlug.has(slug)).map(([slug, when]) => [slug, typeof when === "string" && /^\d{4}(-\d{2})?$/.test(when) ? when : null])),
    wishes: Object.fromEntries(object(v.wishes).flatMap(([year, list]) => { const places = /^\d{4}$/.test(year) && Array.isArray(list) ? [...new Set(list)].filter((s) => bySlug.has(s as string)).slice(0, MOST_WISHES) : []; return places.length ? [[year, places as string[]]] : []; })),
    person: Number.isInteger(v.person) && v.person! > 0 && v.person! < 100 ? v.person! : null,
  };
}

/** In January the list is a promise; after that it is simply this year's list. In December the next year may begin. */
export const pakkaYears = (now = new Date()) => (now.getMonth() === 11 ? [now.getFullYear(), now.getFullYear() + 1] : [now.getFullYear()]);
export const isSeason = (year: number, now = new Date()) => (now.getFullYear() === year && now.getMonth() === 0) || (now.getFullYear() === year - 1 && now.getMonth() === 11);
