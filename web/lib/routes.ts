// The only API calls a browser may make through /api. Anything else is a 404 here and never reaches the API.
const ID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const ALLOWED: [string, RegExp][] = [
  ["GET", /^(?:config|usage|conversations|trips)$/],
  ["POST", /^(?:chat|trips|feedback)$/],
  ["GET", new RegExp(`^(?:conversations|trips)/${ID}$`)],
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
