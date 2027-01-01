// A trip on one page of the passport: what it holds, where its photos and stamps lie, and the words that follow from it. The page on
// screen and the picture to share use the same places, in parts of a sheet 1080 wide.
import { MONTHS } from "./season.ts";
import { placesOf, spotOf } from "./passport.ts";

export const MOST_PHOTOS = 3, TITLE_ROOM = 34, CAPTION_ROOM = 28, PHOTO = { w: 1000, h: 800 };
export type PageItem = { id: string; place: string; caption: string; /** Theirs, and not our painting. */ photo: boolean };
/** `id` and `link` are only told to its owner. */
export type TripPage = { title: string; called: string; when: string | null; km: number | null; owner: boolean; id?: string; link?: string | null; items: PageItem[] };
export type TripPageItem = { id: string; title: string; when: string | null; linked: boolean; places: string[] };
export const isPageId = (id: string) => /^[A-Za-z0-9_-]{12}$/.test(id);
export const photoAt = (address: string, item: { id: string }) => `/api/pages/${address}/photos/${item.id}`;

/** A white frame as wide as 1: its edge, the height of the photo in it, the strip for words, and all of it. */
export const FRAME = { edge: 0.036, photo: 0.7424, words: 0.135, high: 0.9134 };
export const BODY = 1100; // How high the part with the photos is on the page.
export type Lay = { x: number; y: number; w: number; tilt: number; /** The middle and the size of its stamp. */ sx: number; sy: number; ss: number };
/** One photo fills the page; two and three go from side to side, each with its stamp in the space beside it. */
export function layOut(count: number, high = BODY): Lay[] {
  const wide = (h: number) => h / FRAME.high;
  if (count < 2) { const w = wide(high - 278); return [{ x: (1080 - w) / 2, y: 0, w, tilt: -1.6, sx: 838, sy: high - 172, ss: 372 }]; }
  if (count === 2) { const h = (high - 22) / 2, w = wide(h), s = Math.min(372, 1010 - w); return [{ x: 36, y: 0, w, tilt: -2.8, sx: (1116 + w) / 2, sy: h / 2, ss: s }, { x: 1044 - w, y: high - h, w, tilt: 2.4, sx: (964 - w) / 2, sy: high - h / 2, ss: s }]; }
  const h = (high - 184) / 2, w = wide(h), step = (high - h) / 2, right = (1116 + w) / 2;
  return [{ x: 36, y: 0, w, tilt: -3.6, sx: right, sy: step / 2 - 10, ss: step * 0.99 }, { x: 1044 - w, y: step, w, tilt: 3, sx: 292, sy: high / 2 + 6, ss: 242 }, { x: 44, y: high - h, w, tilt: -2.2, sx: right, sy: high - step / 2 + 10, ss: step * 0.99 }];
}
/** The way from one photo to the next, drawn in dashes under them. */
export function trail(count: number, high = BODY): string {
  const at = layOut(count, high).map((l) => [l.x + l.w / 2, l.y + (l.w * FRAME.high) / 2] as const), [first] = at, last = at.at(-1)!;
  const way = at.slice(1).map(([x, y], i) => { const [fx, fy] = at[i]!, side = x > fx ? 1 : -1; return `C${fx + side * 520},${fy + 60} ${x - side * 560},${y - 60} ${x},${y}`; }).join("");
  if (count < 2) return "";
  const { sx, sy, ss } = layOut(count, high).at(-1)!, side = sx > last[0] ? 1 : -1; // It ends at the last stamp.
  return `M${first![0]},${first![1]}${way}Q${last[0] + side * 260},${last[1] + 150} ${sx - side * ss * 0.53},${sy + 30}`;
}

const COUNT = ["", "one day", "two days", "three days", "four days", "five days", "six days", "seven days", "eight days", "nine days", "ten days"];
/** "Hunza in six days", while it fits. */
export const titleFor = (to: string, days: number) => { const whole = `${to} in ${COUNT[days] ?? `${days} days`}`; return whole.length <= TITLE_ROOM ? whole : to.slice(0, TITLE_ROOM); };
export const monthOf = (when: string | null) => (!when ? "" : when.length > 4 ? `${MONTHS[Number(when.slice(5)) - 1]} ${when.slice(0, 4)}` : when);
/** "Awais, June 2026". */
export const byLine = (page: Pick<TripPage, "called" | "when">) => [page.called.trim(), monthOf(page.when)].filter(Boolean).join(", ");
/** The line at the foot: only what is known. The road when the trip was planned here, and the highest place on the page that someone can stand on. */
export function factOf(page: Pick<TripPage, "km"> & { items: { place: string }[] }): string {
  const top = placesOf(page.items.map((i) => i.place)).filter((s) => s.height && !s.seen).sort((a, b) => b.height! - a.height!)[0];
  return [page.km && `${page.km.toLocaleString("en")} km by road`, top && page.items.length > 1 && `up to ${top.height!.toLocaleString("en")} m at ${top.short}`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase());
}
/** What goes with the link into a chat. */
export const inviteTo = (page: Pick<TripPage, "title" | "items">) => `${page.title}: ${placesOf(page.items.map((i) => i.place)).map((s) => s.short).join(", ")}`;
export const knownPlace = (slug: unknown): slug is string => typeof slug === "string" && !!spotOf(slug);
