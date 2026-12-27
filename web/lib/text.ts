/** The API separates short facts with " · "; commas read better in the road-sign typeface. */
export const commas = (text: string) => text.replaceAll(" · ", ", ");

/** "Go north. [^1] [^2]" -> Markdown links the answer renderer turns into citation buttons. */
export const citationLinks = (text: string) => text.replace(/(\[\^\d+\])\s+(?=\[\^\d+\])/g, "$1").replace(/\[\^(\d+)\]/g, "[$1](#cite-$1)");
