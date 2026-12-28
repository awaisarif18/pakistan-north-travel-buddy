import { MONTHS } from "./season.ts";

/** One answer to "I want to see …". The months come from the place's own season in the guide. */
export type Wish = { slug: string; name: string; to: string; days: number; months: number[]; words: string; picture: string; focus: number; credit: { text: string; href: string } | null };
export type Wishes = Record<string, Wish[]>;
export type Found = { kind: "yes"; places: Wish[] } | { kind: "days"; place: Wish } | { kind: "month"; months: number[]; instead: { wish: string; place: Wish }[] };

/** The places that fit; or the quickest one when there are too few days; or, out of season, what else is open that month. */
export function find(wishes: Wishes, wish: string, month: number, days: number): Found {
  const all = wishes[wish] ?? [], open = all.filter((p) => p.months.includes(month)), fits = open.filter((p) => p.days <= days);
  if (fits.length) return { kind: "yes", places: fits };
  if (open.length) return { kind: "days", place: open.reduce((a, b) => (b.days < a.days ? b : a)) };
  const instead = Object.entries(wishes).flatMap(([other, list]) => list.filter((p) => p.months.includes(month)).map((place) => ({ wish: other, place })));
  return { kind: "month", months: [...new Set(all.flatMap((p) => p.months))].sort((a, b) => a - b), instead: instead.filter((o, i) => instead.findIndex((x) => x.place.slug === o.place.slug) === i).slice(0, 3) };
}

/** "May to September, December to February": runs of months, going round the end of the year. */
export function spans(months: number[]): string {
  const on = new Set(months);
  if (!on.size || on.size === 12) return on.size ? "all year" : "";
  return months.filter((m) => !on.has((m + 11) % 12)).map((start) => {
    let end = start;
    while (on.has((end + 1) % 12)) end = (end + 1) % 12;
    return start === end ? MONTHS[start]! : `${MONTHS[start]} to ${MONTHS[end]}`;
  }).join(", ");
}
