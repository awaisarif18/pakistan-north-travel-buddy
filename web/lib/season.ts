export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FIND = new RegExp(MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join("|"), "g");

/** Months (0 to 11) in words such as "June to September" or "May-June, October". Empty when the words name no month. */
export function monthsIn(season: string | null): number[] {
  if (!season) return [];
  const found = new Set<number>();
  for (const part of season.split(/,|;|\band\b|\bor\b/)) {
    const named = [...part.matchAll(FIND)].map((m) => MONTHS.findIndex((name) => name.startsWith(m[0].slice(0, 3))));
    if (named.length < 2 || !/\bto\b|[-–]|through|until/.test(part)) named.forEach((m) => found.add(m));
    else for (let m = named[0]!; ; m = (m + 1) % 12) { found.add(m); if (m === named[1]) break; }
  }
  return [...found].sort((a, b) => a - b);
}
