"use client";
// Someone's passport while a page is open. A guest's stays in this browser; an account's is saved, and takes in what the
// browser kept from before they joined. Every part of a page that shows or changes it goes through here.
import { useEffect, useSyncExternalStore } from "react";
import { countEvent } from "./invite";
import { isKept, KEPT } from "./kept";
import { EMPTY, merge, MOST_WISHES, tidy, type Passport } from "./passport";
import { whoIsHere } from "./viewer";

const STARTED = "north-passport-started", WAIT = 500, AGAIN = 6000;
type State = { ready: boolean; member: boolean; passport: Passport; failed: boolean };
/** In `add`, an empty month takes the month off a stamp. */
type Change = { add?: Passport["visits"]; remove?: string[]; wishes?: Passport["wishes"]; person?: number; claims?: Record<string, boolean> };
const START: State = { ready: false, member: false, passport: EMPTY, failed: false };
let state = START, opening: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((tell) => tell()); };
const listen = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };

const read = (): Passport => { try { return tidy(JSON.parse(localStorage.getItem(KEPT) ?? "null")); } catch { return EMPTY; } };
const keep = (passport: Passport) => { try { localStorage.setItem(KEPT, JSON.stringify(passport)); } catch { /* A private window: it lasts as long as the page. */ } };

type Waiting = Required<Omit<Change, "person">> & { person?: number };
const none = (): Waiting => ({ add: {}, remove: [], wishes: {}, claims: {} });
let waiting = none(), timer: ReturnType<typeof setTimeout> | undefined, sending = false;
const isWaiting = () => Object.keys(waiting.add).length + waiting.remove.length + Object.keys(waiting.wishes).length + Object.keys(waiting.claims).length > 0 || !!waiting.person;
const post = (body: object, leaving = false) => fetch("/api/passport", { method: "POST", keepalive: leaving, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok, () => false);

async function send() {
  clearTimeout(timer);
  if (sending || !isWaiting()) return;
  const now = waiting;
  waiting = none();
  sending = true;
  const ok = await post(now);
  sending = false;
  if (!ok) { // Put back what did not arrive, under anything changed since.
    const add = { ...now.add, ...waiting.add };
    waiting.remove.forEach((slug) => delete add[slug]);
    waiting = { add, remove: [...now.remove.filter((slug) => !(slug in add)), ...waiting.remove], wishes: { ...now.wishes, ...waiting.wishes }, claims: { ...now.claims, ...waiting.claims }, person: waiting.person ?? now.person };
  }
  if (state.failed === ok) set({ failed: !ok });
  if (isWaiting()) timer = setTimeout(send, ok ? 0 : AGAIN);
}

function asMember(mine: Passport) {
  const brought = isKept() ? merge(read(), mine) : null; // Known only together, so a page never acts on half of it.
  set({ ready: true, member: true, passport: brought ? { ...mine, visits: { ...mine.visits, ...brought.add }, wishes: { ...mine.wishes, ...brought.wishes }, person: mine.person ?? brought.person, claims: [...mine.claims, ...Object.keys(brought.claims)] } : mine });
  if (!brought) { try { localStorage.removeItem(KEPT); } catch { /* Nothing was kept. */ } return; }
  void post(brought).then((ok) => { if (ok) localStorage.removeItem(KEPT); else set({ failed: true }); }); // Otherwise it stays here and the next page tries again.
}

/** Finds the passport of whoever is here. A page that already knows says so: theirs, or null for a guest. */
export function open(known?: Passport | null): Promise<void> {
  if (state.ready) return Promise.resolve();
  if (known) { asMember(tidy(known)); return Promise.resolve(); }
  if (known === null) { set({ ready: true, member: false, passport: read() }); return Promise.resolve(); }
  return (opening ??= whoIsHere().then(async ({ name }) => {
    if (!name) return open(null);
    const response = await fetch("/api/passport");
    if (!response.ok) throw new Error("passport");
    asMember(tidy(await response.json()));
  }).catch(() => { opening = null; set({ failed: true }); }));
}

export function change({ add = {}, remove = [], wishes = {}, person, claims = {} }: Change) {
  const was = state.passport, visits = { ...was.visits, ...Object.fromEntries(Object.entries(add).map(([slug, when]) => [slug, when || (when === "" ? null : was.visits[slug] ?? null)])) };
  remove.forEach((slug) => delete visits[slug]);
  const passport: Passport = { ...was, claims: [...was.claims.filter((c) => claims[c] !== false), ...Object.keys(claims).filter((c) => claims[c] && !was.claims.includes(c))], visits, wishes: Object.fromEntries(Object.entries({ ...was.wishes, ...wishes }).filter(([, list]) => list.length)), person: person ?? was.person };
  set({ passport });
  try { if (Object.keys(add).length && !localStorage.getItem(STARTED)) { localStorage.setItem(STARTED, "1"); if (!Object.keys(was.visits).length) countEvent("started"); } } catch { /* Not counted. */ }
  if (!state.member) return keep(passport);
  for (const slug of remove) delete waiting.add[slug];
  waiting = { add: { ...waiting.add, ...add }, remove: [...new Set([...waiting.remove.filter((slug) => !(slug in add)), ...remove])], wishes: { ...waiting.wishes, ...wishes }, claims: { ...waiting.claims, ...claims }, person: person ?? waiting.person };
  clearTimeout(timer);
  timer = setTimeout(send, WAIT);
}
export const toggle = (slug: string) => (slug in state.passport.visits ? change({ remove: [slug] }) : change({ add: { [slug]: null } }));
/** Puts a place on the list of a year or takes it off. Reads the list as it is now, so that two quick taps both count. */
export function toggleWish(year: number, slug: string) {
  const list = state.passport.wishes[year] ?? [];
  if (list.includes(slug)) change({ wishes: { [year]: list.filter((s) => s !== slug) } });
  else if (list.length < MOST_WISHES) change({ wishes: { [year]: [...list, slug] } });
}

/** Makes the public page of a member's passport, renames it, or takes it back. What is still on its way goes first. */
export async function setLink(name: string | null): Promise<boolean> {
  await send();
  const response = await fetch("/api/passport/link", name === null ? { method: "DELETE" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }).catch(() => null);
  if (!response?.ok) return false;
  const { link } = tidy(await response.json());
  if (link && !state.passport.link) countEvent("linked");
  set({ passport: { ...state.passport, link } });
  return true;
}

if (typeof window !== "undefined") {
  addEventListener("pagehide", () => { if (state.member && isWaiting()) { void post(waiting, true); waiting = none(); } });
  addEventListener("online", () => void send());
}

/** What is known now, without asking for anything: for the parts around a page that looks after the asking itself. */
export const usePassportNow = () => useSyncExternalStore(listen, () => state, () => START);

/** `mine` is what the server already knows: a passport, or null for a guest. Left out on pages that are the same for everyone. */
export function usePassport(mine?: Passport | null): State {
  const now = useSyncExternalStore(listen, () => state, () => START);
  useEffect(() => { void open(mine); }, [mine]);
  return now.ready || !mine ? now : { ...now, member: true, passport: mine }; // Shown at once, but not "ready" before this browser has been looked at.
}
