/** The API separates short facts with " · "; commas read better. */
export const commas = (text: string) => text.replaceAll(" · ", ", ");

/** "Go north. [^1] [^2]" -> Markdown links the answer renderer turns into citation buttons. */
export const citationLinks = (text: string) => text.replace(/(\[\^\d+\])\s+(?=\[\^\d+\])/g, "$1").replace(/\[\^(\d+)\]/g, "[$1](#cite-$1)");

/** When someone may ask again, in their own time: "at 4:15 pm" or "tomorrow at 9:05 am". */
export function opensAt(iso: string | null, now = new Date()): string {
  if (!iso) return "within a day";
  const at = new Date(iso), time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\s?([AP])M/, (_, h) => ` ${h.toLowerCase()}m`);
  return `${at.toDateString() === now.toDateString() ? "" : "tomorrow "}at ${time}`;
}

/** "3,700m" and "2-3km" as "3,700 m" and "2–3 km", so figures read the same on every page. */
export const units = (text: string) => text.replace(/(\d)-(?=\d)/g, "$1–").replace(/(\d)\s?(km|m|kg|ft)\b/g, "$1\u00a0$2");
