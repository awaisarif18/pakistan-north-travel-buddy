// The only API calls a browser may make through /api. Anything else is a 404 here and never reaches the API.
const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const ALLOWED: [string, RegExp][] = [
  ["GET", /^(?:config|usage|conversations|trips|passport)$/],
  ["POST", /^(?:chat|trips|feedback|passport)$/],
  ["GET", new RegExp(`^(?:conversations|trips)/${ID}$`)],
  ["POST", /^passport\/link$/],
  ["DELETE", /^passport\/link$/],
  ["DELETE", new RegExp(`^(?:conversations|trips)/${ID}$`)],
  ["GET", new RegExp(`^trips/${ID}/export/(?:md|html|ics)$`)],
];
export const isAllowed = (method: string, path: string) => ALLOWED.some(([m, pattern]) => m === method && pattern.test(path));

/** Another website must not be able to post as a visitor. */
export function isSameOrigin(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = headers.get("origin");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === headers.get("host");
}

/** The visitor's address as our own web server saw it: the last entry, since a visitor can invent the earlier ones. */
export function clientAddress(forwarded: string | null): string | null {
  const last = forwarded?.split(",").at(-1)?.trim().replace(/^::ffff:/, "") ?? "";
  return !last || last === "::1" || last.startsWith("127.") ? null : last;
}

/** Where to go after signing in: only a page of this site. */
export const safeNext = (next: string | null | undefined) => (next && /^\/(?![/\\])[^\s\\]*$/.test(next) && next.length < 600 ? next : "/ask");
