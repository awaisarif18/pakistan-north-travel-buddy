"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { commas } from "@/lib/text";
import type { Preferences, Trip } from "@/lib/types";
import { CitedText, Sources } from "./cited-text";
import { AfterReading } from "./invite";
import { LiveDetails, MapView } from "./live-panel";
import { Profile } from "./profile";
import { remove, useSaved } from "./saved";
import { lookUp } from "@/lib/lookup";
import { spotOf } from "@/lib/passport";
import { DeleteButton, Notice, useWide } from "./ui";
import { pictured, Scene } from "./scene";
import { View } from "./view";

const change = (p: Preferences, changes: Partial<Preferences> = {}) => {
  const next = { ...p, ...changes };
  return `/trips?${new URLSearchParams(Object.entries(next).map(([k, v]) => [k, String(v)]))}`;
};
const EXPORTS = { md: "Text file", html: "Print or PDF", ics: "Calendar" };
const TITLES = { complete: "", partial: "Some days or details could not be established from the guide, so this outline is partial.", unsupported: "The guide does not cover this trip." };

function Checklist({ trip }: { trip: Trip }) {
  const key = `checklist-${trip.id}`;
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { try { setDone(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { /* A private window without storage. */ } }, [key]);
  const toggle = (item: string) => {
    const next = done.includes(item) ? done.filter((d) => d !== item) : [...done, item];
    setDone(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Ticks just won't be remembered. */ }
  };
  return (
    <ul className="space-y-2">
      {trip.checklist.map((item) => (
        <li key={item}><label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-night" checked={done.includes(item)} onChange={() => toggle(item)} /><span className={done.includes(item) ? "text-muted line-through" : ""}>{item}</span></label></li>
      ))}
    </ul>
  );
}

export function TripScreen({ trip }: { trip: Trip }) {
  const wide = useWide(), router = useRouter(), { reload, viewer, canSignIn } = useSaved(), end = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState(false);
  const { preferences: p, live } = trip, sources = `s-${trip.id}`;
  const cited = (text: string) => <CitedText text={text} citations={trip.citations} sourcesId={sources} />;
  const heading = "display mb-5 text-[clamp(1.6rem,3vw,2.1rem)]";
  const picture = lookUp(p.destination)?.drawn ? lookUp(p.destination) : null;
  return (
    <>
    <header data-sky className="relative text-white">
      {picture?.drawn ? <View slug={picture.slug} peaks={picture.drawn.peaks} sky={picture.drawn.light} eager className="h-[min(66svh,38rem)] min-h-[27rem]" /> : <div className="h-[27rem] bg-linear-to-b from-[#28476f] via-[#8d9bb8] to-[#fde0c2]" />}
      <div className="absolute inset-x-0 top-0 mx-auto max-w-[100rem] px-5 pt-24 sm:px-8 sm:pt-28">
        <p className="text-xl font-semibold">{p.departure} to</p>
        <h1 className="display mt-1 break-words text-[clamp(2.6rem,8vw,6.2rem)]">{p.destination}</h1>
        <p className="mt-4 text-lg font-semibold">{trip.header.stats.join(", ")}</p>
      </div>
      <dl className="bg-night"><div className="mx-auto flex max-w-[100rem] flex-wrap gap-x-14 gap-y-4 px-5 py-6 sm:px-8">
        {trip.header.metrics.map((m) => <div key={m.label}><dt className="text-[0.95rem] text-white/70">{m.label}</dt><dd className="text-xl font-bold leading-snug">{m.value}</dd></div>)}
      </div></dl>
    </header>
    <div className="mx-auto max-w-[100rem] min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,44%)]">
      <article className="mx-auto w-full max-w-[48rem] space-y-14 min-[1180px]:mx-0 px-5 pb-20 pt-10 sm:px-8">
        <div className="space-y-5 empty:hidden">
          {trip.status !== "complete" && (
            <Notice tone="warning">
              <p>{TITLES[trip.status]}</p>
              {trip.suggestions.length > 0 && <p className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 font-bold">{trip.suggestions.map((s) => <Link key={s.label} className="underline underline-offset-4" href={change(p, s.changes)}>{s.label}</Link>)}</p>}
            </Notice>
          )}
          {trip.overview && <div className="text-[1.2rem]">{cited(trip.overview)}</div>}
        </div>
        {live && wide === false && <section aria-label="Map and conditions" className="space-y-4">{live.map && <MapView inline data={live.map} className="h-96 overflow-hidden rounded-2xl" />}<LiveDetails live={live} place={p.destination} /></section>}
        <Profile profile={trip.profile} />
        {trip.days.length > 0 && (
          <section>
            <h2 className={heading}>Day by day</h2>
            <ol className="space-y-5">
              {trip.days.map((day) => {
                const names = [trip.profile?.stops[day.day]?.place, ...day.chips.map((c) => c.replace("📍 ", "").split(" · ")[0])]; // The day's highest place first.
                const where = names.map(lookUp).find((f) => f && (f.drawn || pictured(f.slug)));
                return (
                  <li key={day.day} className="card overflow-hidden sm:grid sm:grid-cols-[9.5rem_minmax(0,1fr)]">
                    <div className="relative h-24 bg-linear-to-b from-[#28476f] via-[#8d9bb8] to-[#fde0c2] sm:h-auto">
                      {where && <Scene slug={where.slug} small className="absolute! inset-0" />}
                      <div className="absolute inset-0 bg-linear-to-b from-night-deep/60 to-transparent to-60%" />
                      <span className="display absolute left-4 top-3.5 text-[2.6rem] text-white"><span className="sr-only">Day </span>{day.day}</span>
                    </div>
                    <div className="min-w-0 p-5 sm:p-6">
                      <h3 className="text-[1.35rem] font-bold leading-tight">{day.title}</h3>
                      <ul className="mb-3 mt-2 flex flex-wrap gap-1.5 text-[0.92rem]">{day.chips.map((c) => <li key={c} className="rounded-md bg-ice px-2 py-0.5 font-medium">{commas(c.replace("📍 ", ""))}</li>)}</ul>
                      {cited(day.text)}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        <section>
          <h2 className={heading}>Before you go</h2>
          <Checklist trip={trip} />
          {trip.limitations.length > 0 && <div className="mt-6"><h3 className="font-bold">What this outline can’t tell you</h3><ul className="mt-1 list-disc space-y-1 pl-5">{trip.limitations.map((l) => <li key={l}>{l}</li>)}</ul></div>}
        </section>
        {(trip.guidance.length > 0 || trip.transport_alternatives) && (
          <section>
            <h2 className={heading}>Good to know</h2>
            {[...trip.guidance, ...(trip.transport_alternatives ? [{ topic: "Other ways to travel", text: trip.transport_alternatives }] : [])].map((g) => (
              <details key={g.topic} open={g.topic === "Safety" || g.topic === "Season"} className="group border-t border-line py-3">
                <summary className="flex justify-between text-lg font-bold hover:text-ember">{g.topic}<span className="text-muted transition group-open:rotate-45" aria-hidden>+</span></summary>
                <div className="mt-2">{cited(g.text)}</div>
              </details>
            ))}
          </section>
        )}
        {trip.options.length > 0 && (
          <section>
            <h2 className={heading}>Also in the area</h2>
            <p className="-mt-2 mb-4 text-muted">Ideas from the guide that are not part of the schedule.</p>
            <div className="space-y-5">{trip.options.map((o) => <div key={o.title}><h3 className="text-lg font-bold">{o.title}</h3><div className="mt-1">{cited(o.text)}</div></div>)}</div>
          </section>
        )}
        <section>
          <h2 className={heading}>Take it with you</h2>
          <div className="flex flex-wrap gap-2.5">
            {lookUp(trip.preferences.destination) && <Link href={`/safarnama/crew?${new URLSearchParams({ place: lookUp(trip.preferences.destination)!.slug, ...(trip.start_date && { when: trip.start_date.slice(0, 7) }) })}`} className="quiet-button">Make a crew truck</Link>}
            {spotOf(lookUp(trip.preferences.destination)?.slug ?? "") && <Link href={`/safarnama/trip?trip=${trip.id}`} className="quiet-button">Make a trip page</Link>}
            {trip.exports.map((kind) => <a key={kind} className="quiet-button" href={`/api/trips/${trip.id}/export/${kind}`} download>{EXPORTS[kind]}</a>)}
            {trip.route_url && <a className="quiet-button" href={trip.route_url} target="_blank" rel="noopener">Route in Google Maps</a>}
            <Link className="quiet-button" href={change(p)}>Change and plan again</Link>
            <DeleteButton label="Delete this trip" onDelete={async () => { if (await remove(`trips/${trip.id}`)) { reload(); router.push("/trips"); } else setProblem(true); }} />
          </div>
          {problem && <div className="mt-3"><Notice tone="error">It could not be deleted. Please try again.</Notice></div>}
        </section>
        <div ref={end} className="space-y-4">
          <Sources id={sources} citations={trip.citations} passages={trip.passages} />
          {trip.notes.map((n) => <p key={n} className="text-[0.95rem] text-muted">{n}</p>)}
        </div>
      </article>
      {wide && (
        <aside aria-label="Map and conditions" className="sticky top-0 h-dvh p-4 pl-0">
          <div className="card flex h-full flex-col overflow-hidden">
            <MapView data={live?.map ?? null} className={live ? "h-[56%] shrink-0" : "flex-1"} />
            {live && <div className="flex-1 overflow-y-auto p-6"><LiveDetails live={live} place={p.destination} /></div>}
          </div>
        </aside>
      )}
    </div>
    {canSignIn && !viewer && <AfterReading moment="trip" ready end={end} board={p.destination} next={`/trips/${trip.id}`} />}
    </>
  );
}
