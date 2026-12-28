/** The API separates short facts with " · "; commas read better. */
export const commas = (text: string) => text.replaceAll(" · ", ", ");

/** "Go north. [^1] [^2]" -> Markdown links the answer renderer turns into citation buttons. */
export const citationLinks = (text: string) => text.replace(/(\[\^\d+\])\s+(?=\[\^\d+\])/g, "$1").replace(/\[\^(\d+)\]/g, "[$1](#cite-$1)");

/** "3,700m" and "2-3km" as "3,700 m" and "2–3 km", so figures read the same on every page. */
export const units = (text: string) => text.replace(/(\d)-(?=\d)/g, "$1–").replace(/(\d)\s?(km|m|kg|ft)\b/g, "$1\u00a0$2");
