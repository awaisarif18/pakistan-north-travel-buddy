// How words are laid out on a truck's boards.
const ROOM = 22; // Letters that can still be read there; a longer name goes by its first word.
const NARROW = /[\sfijlrtI.,'’\-]/, WIDE = /[mwMW]/, CAPITAL = /\p{Lu}|\d/u;

/** The words as painted: tidied, shortened if they must be, and each beginning with a capital. */
export function forBoard(words: string): string {
  const whole = words.trim().replace(/\s+/g, " "), short = [...whole].length > ROOM ? whole.split(" ")[0]! : whole;
  return [...short].slice(0, ROOM).join("").replace(/(^|\s)(\p{Ll})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
}

/** Joined scripts, such as Urdu, keep their shape only if their letters stay together. */
export const isLatin = (words: string) => /^[\p{Script=Latin}\p{M}\p{N}\p{P}\s]*$/u.test(words);

/** Two lines at most: the first word, and the rest. */
export function rowsOf(words: string): string[] {
  const parts = words.split(" ");
  return !isLatin(words) ? [words] : parts.length > 2 ? [parts[0]!, parts.slice(1).join(" ")] : parts;
}

/** Roughly how wide a line is, in letter heights, so that it can be made to fit without measuring. */
export const widthOf = (line: string) => Math.max(2.2, [...line].reduce((sum, c) => sum + (!isLatin(c) ? 0.5 : WIDE.test(c) ? 0.98 : NARROW.test(c) ? 0.42 : CAPITAL.test(c) ? 0.76 : 0.6), 0));
