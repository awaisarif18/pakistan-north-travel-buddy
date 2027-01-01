import { notFound } from "next/navigation";
import { Daily, type Day } from "@/components/daily";
import { load } from "@/lib/api";
import type { Moment, PassportEvent } from "@/lib/invite";
import { getViewer } from "@/lib/auth";
import { isOwner } from "@/lib/owner";

export const metadata = { title: "Numbers", robots: { index: false } };
type Numbers = {
  totals: { questions: number; trips: number }; accounts: number; signups: { google: number; email: number }; ratings: { up: number; down: number };
  typical_seconds: { questions: number | null; trips: number | null }; invites: Partial<Record<Moment, { shown?: number; clicked?: number; joined?: number }>>; passport: { people: number; places: number; wishing: number; links: number; crews: number; seats: number; pages: number; photos: number; megabytes: number; events: Partial<Record<PassportEvent, number>> }; ai_calls_today: { used: number; limit: number }; days: Day[];
};

const INVITES: [Moment, string][] = [["answer", "After an answer"], ["trip", "After a trip"], ["start", "Back on a starting page"], ["questions", "Out of free questions"], ["trips", "Out of free trips"], ["passport", "Keeping or sharing a passport"], ["crew", "A crew truck, or a seat in one"], ["page", "Keeping or sharing a trip page"]];

/** For the owner only; to anyone else this address does not exist. */
export default async function Page() {
  if (!isOwner(await getViewer())) notFound();
  const n = await load<Numbers>("numbers"), joined = n.signups.google + n.signups.email, today = n.days.at(-1)!;
  const took = (what: "map" | "me" | "place" | "pakka" | "stamps" | "badges" | "badge" | "together" | "crew" | "page") => [n.passport.events[`shared-${what}`] ?? 0, n.passport.events[`saved-${what}`] ?? 0];
  const seconds = (s: number | null) => (s === null ? "no data yet" : `${s} s`);
  const tiles: [string, string | number, string][] = [
    ["Sign-ups", joined, `${n.signups.google} with Google, ${n.signups.email} by email. ${n.accounts} ${n.accounts === 1 ? "account" : "accounts"} now`],
    ["Questions answered", n.totals.questions, "including 120 on the old app"], ["Trips planned", n.totals.trips, "including 28 on the old app"],
    ["People today", today.people, "asked or planned something"],
    ["AI calls today", `${n.ai_calls_today.used} of ${n.ai_calls_today.limit}`, "the whole site’s daily limit"],
    ["“Was this right?”", `${n.ratings.up} yes, ${n.ratings.down} no`, `Typical wait: ${seconds(n.typical_seconds.questions)} for a question, ${seconds(n.typical_seconds.trips)} for a trip`],
  ];
  return (
    <div className="mx-auto max-w-[80rem] px-5 py-12 sm:px-8 lg:py-16">
      <h1 className="display text-[clamp(2.3rem,5vw,3.6rem)]">Numbers</h1>
      <p className="mt-3 text-lg text-muted">Only you can see this page. Days are in Pakistan time.</p>
      <dl className="mt-9 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(([label, value, note]) => <div key={label} className="border-t-2 border-ink pt-3"><dt className="font-semibold text-muted">{label}</dt><dd><span className="mt-1 block text-[2.1rem] font-extrabold leading-tight tracking-tight">{typeof value === "number" ? value.toLocaleString("en") : value}</span><span className="block text-[0.95rem] text-muted">{note}</span></dd></div>)}
      </dl>
      <div className="mt-12 grid gap-5 lg:grid-cols-3"><Daily title="Sign-ups" days={n.days} of="signups" /><Daily title="Questions" days={n.days} of="questions" /><Daily title="Trips" days={n.days} of="trips" /></div>
      <section className="mt-12 max-w-[44rem]">
        <h2 className="text-lg font-bold">Passports</h2>
        <p className="text-muted">{n.passport.events.started ?? 0} maps started. {n.passport.people} {n.passport.people === 1 ? "member has" : "members have"} painted {n.passport.places} places, and {n.passport.wishing} keep a list for the year. {n.passport.links} public {n.passport.links === 1 ? "page is" : "pages are"} on, and maps were compared {n.passport.events.compared ?? 0} times. {n.passport.crews} crew {n.passport.crews === 1 ? "truck" : "trucks"} with {n.passport.seats} seats filled. {n.passport.pages} trip {n.passport.pages === 1 ? "page" : "pages"} with {n.passport.photos} {n.passport.photos === 1 ? "photo" : "photos"}, {n.passport.megabytes} MB. New photos are refused above 1,500 MB.</p>
        <table className="mt-3 w-full text-right tabular-nums">
          <thead><tr className="border-b-2 border-ink">{["Picture", "Shared", "Saved"].map((h, i) => <th key={h} scope="col" className={`py-2 font-bold ${i ? "" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>{([["map", "The map"], ["me", "Truck card with a person"], ["place", "Truck card of a place"], ["pakka", "The list for the year"], ["stamps", "A page of stamps"], ["badges", "All badges"], ["badge", "One badge"], ["together", "Two maps together"], ["crew", "A crew truck"], ["page", "A trip page"]] as const).map(([what, words]) => <tr key={what} className="border-b border-line"><th scope="row" className="py-1.5 text-left font-medium">{words}</th>{took(what).map((v, i) => <td key={i} className={v ? "" : "text-muted"}>{v}</td>)}</tr>)}</tbody>
        </table>
      </section>
      <section className="mt-12 max-w-[44rem]">
        <h2 className="text-lg font-bold">Pop-ups that ask people to join</h2>
        <p className="text-muted">The last 30 days. “Joined” counts new accounts that came from that pop-up.</p>
        <table className="mt-3 w-full text-right tabular-nums">
          <thead><tr className="border-b-2 border-ink">{["When", "Shown", "Clicked", "Joined"].map((h, i) => <th key={h} scope="col" className={`py-2 font-bold ${i ? "" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>{INVITES.map(([moment, when]) => <tr key={moment} className="border-b border-line"><th scope="row" className="py-1.5 text-left font-medium">{when}</th>{(["shown", "clicked", "joined"] as const).map((step) => { const v = n.invites[moment]?.[step] ?? 0; return <td key={step} className={v ? "" : "text-muted"}>{v}</td>; })}</tr>)}</tbody>
        </table>
      </section>
      <details className="mt-8">
        <summary className="link w-fit">Every day as a table</summary>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[40rem] text-right tabular-nums">
          <thead><tr className="border-b-2 border-ink">{["Day", "Sign-ups", "People", "Questions", "Trips", "Failed", "Turned away, busy"].map((h, i) => <th key={h} scope="col" className={`py-2 font-bold ${i ? "" : "text-left"}`}>{h}</th>)}</tr></thead>
          <tbody>{[...n.days].reverse().map((d) => <tr key={d.day} className="border-b border-line"><th scope="row" className="py-1.5 text-left font-medium">{d.day}</th>{[d.signups, d.people, d.questions, d.trips, d.failed, d.busy].map((v, i) => <td key={i} className={v ? "" : "text-muted"}>{v}</td>)}</tr>)}</tbody>
        </table></div>
      </details>
    </div>
  );
}
