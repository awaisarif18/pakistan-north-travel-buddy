// The invitations to join: which moments there are, how long each stays away, and what is kept while someone joins.

/** answer, trip: after reading one. start: back on a starting page. questions, trips: today's free ones are used up. passport: keeping or sharing what they made there. crew: a truck for friends, or a seat in one. page: a trip page. */
export const MOMENTS = ["answer", "trip", "start", "questions", "trips", "passport", "crew", "page"] as const;
export type Moment = (typeof MOMENTS)[number];
export type Step = "shown" | "clicked";
export const isMoment = (value: unknown): value is Moment => MOMENTS.includes(value as Moment);

const DAY = 864e5, CARD = "north-welcome", LIMIT = "north-limit", WAITING = "north-waiting";

/** Whether an invitation may open by itself: the card once in 7 days, "that was your last question" once a day. If it could not be remembered, never. */
export function mayOpen(kind: "card" | "limit"): boolean {
  try { return Date.now() - Number(localStorage.getItem(kind === "card" ? CARD : LIMIT) ?? 0) > (kind === "card" ? 7 : 1) * DAY; } catch { return false; }
}
export const opened = (kind: "card" | "limit") => { try { localStorage.setItem(kind === "card" ? CARD : LIMIT, String(Date.now())); } catch { /* It opened because someone asked for it. */ } };

export const count = (moment: Moment, step: Step) => { fetch("/api/invite", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ moment, step }) }).catch(() => {}); };

/** What happens with a passport: a map is started, a link to it is made, two maps are compared, and a picture is shared or saved. */
export const EVENTS = ["started", "linked", "compared", ...(["shared", "saved"] as const).flatMap((how) => (["map", "me", "place", "pakka", "stamps", "badges", "badge", "together", "crew", "page"] as const).map((what) => `${how}-${what}` as const))] as const;
export type PassportEvent = (typeof EVENTS)[number];
export const countEvent = (event: PassportEvent) => { fetch("/api/invite", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event }) }).catch(() => {}); };

/** A question that met the daily limit waits here while its owner joins. Not in this tab only: a confirmation email opens another one. */
export const keepQuestion = (question: string) => { try { localStorage.setItem(WAITING, JSON.stringify({ question, at: Date.now() })); } catch { /* They can type it again. */ } };
export function takeQuestion(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(WAITING) ?? "null");
    localStorage.removeItem(WAITING);
    return typeof kept?.question === "string" && Date.now() - kept.at < DAY ? kept.question : null;
  } catch { return null; }
}

/** The first stop after signing in (app/welcome). `fresh` is for a new account: the truck sets off with its owner's name on it. */
export const landing = (next: string, { fresh = false, from }: { fresh?: boolean; from?: Moment } = {}) =>
  `/welcome?${new URLSearchParams({ ...(fresh && { new: "1" }), ...(fresh && from && { from }), next })}`;
export const signUpLink = (next: string, from: Moment, email = false) => `/signup?${new URLSearchParams({ next, from, ...(email && { way: "email" }) })}`;
