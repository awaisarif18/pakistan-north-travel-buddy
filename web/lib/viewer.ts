export type Visitor = { name: string | null; canSignIn: boolean };
let asked: Promise<Visitor> | null = null;

/** Who is here, for pages that are built ahead. Asked once per page load, however many parts want to know. */
export const whoIsHere = () => (asked ??= fetch("/api/viewer").then((r) => { if (!r.ok) throw new Error("viewer"); return r.json() as Promise<Visitor>; }).catch((error) => { asked = null; throw error; }));

const TITLES = /^(?:m|mr|mrs|ms|dr|prof|syed|syeda|sheikh|shaikh|hafiz|haji)\.?$/i, FIRST_OF_TWO = /^(?:mu?[ho]+am[mae]+d|mohd|md|محمد)\.?$/i;
/** What to call someone: "Awais" for Muhammad Awais, since Muhammad is rarely the name people go by when there is another. */
export function calledBy(name: string): string {
  const words = name.trim().split(/\s+/).filter((w, i, all) => !(TITLES.test(w) && i < all.length - 1));
  return (words.length > 1 && FIRST_OF_TWO.test(words[0]!) ? words[1] : words[0]) ?? "";
}
