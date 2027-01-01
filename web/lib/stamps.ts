// What a stamp says and in which ink, and the code lines at the foot of a passport.
import { MONTHS } from "./season.ts";
import type { Ink, Spot } from "./passport.ts";

export type Season = "blossom" | "gold" | "frost";
export const PER_PAGE = 12;
/** Some months have an ink of their own: the blossom of March and April, the gold of October, and winter. */
export function seasonOf(when: string | null | undefined): Season | null {
  const month = Number(when?.slice(5, 7) || 0);
  return month === 3 || month === 4 ? "blossom" : month === 10 ? "gold" : month === 12 || month === 1 || month === 2 ? "frost" : null;
}
export const SEASON_WORDS: Record<Season, string> = { blossom: "Blossom ink, for March and April", gold: "Gold ink, for October", frost: "Frost ink, for December to February" };
export const INKS: Record<Ink | Season, string> = { blue: "#1c3f8c", red: "#b2222a", green: "#146842", violet: "#682678", brown: "#78461a", blossom: "#c92f6b", gold: "#a86f05", frost: "#21799c" };
export const inkOf = (spot: Spot, when?: string | null) => INKS[seasonOf(when) ?? spot.ink];

/** "2024-06" as "Jun 2024", and a year as it is. */
export const dateOf = (when: string | null | undefined) => (!when ? "" : when.length > 4 ? `${MONTHS[Number(when.slice(5)) - 1]!.slice(0, 3)} ${when.slice(0, 4)}` : when);
/** The foot of a stamp: how high, and when. */
export const footOf = (spot: Spot, when?: string | null) => [spot.height && `${spot.height.toLocaleString("en")} m`, dateOf(when)].filter(Boolean).join(" · ").toUpperCase() || spot.kind.toUpperCase();

const LINE = 36;
const coded = (words: string) => words.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]+/g, "<").replace(/^<|<$/g, "");
/** Two lines in the manner of a passport, made of what is really on the page: the name, the rank, the count and the newest places. */
export function codeLines(name: string, rank: string, count: number, all: number, codes: string[]): [string, string] {
  const line = (start: string) => start.slice(0, LINE).padEnd(LINE, "<");
  return [line(`P<NORTH<<${coded(name) || "TRAVELER"}<<${coded(rank)}`), line(`${String(count).padStart(3, "0")}OF${all}<<${codes.slice(0, 6).join("<")}`)];
}
