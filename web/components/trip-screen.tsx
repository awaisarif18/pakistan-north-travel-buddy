"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { commas } from "@/lib/text";
import type { Preferences, Trip } from "@/lib/types";
import { CitedText, Sources } from "./cited-text";
import { LiveDetails, MapView } from "./live-panel";
import { Profile } from "./profile";
import { remove, useSaved } from "./saved";
import { DeleteButton, Notice, Stone, useWide } from "./ui";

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
        <li key={item}><label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-sign" checked={done.includes(item)} onChange={() => toggle(item)} /><span className={done.includes(item) ? "text-muted line-through" : ""}>{item}</span></label></li>
      ))}
    </ul>
  );
}

export function TripScreen({ trip }: { trip: Trip }) {
  const wide = useWide(), router = useRouter(), { reload } = useSaved();
  const [problem, setProblem] = useState(false);
  const { preferences: p, live } = trip, sources = `s-${trip.id}`;
  const cited = (text: string) => <CitedText text={text} citations={trip.citations} sourcesId={sources} />;
  const heading = "mb-4 text-[1.65rem] font-extrabold tracking-[-0.01em]";
  const distance = trip.header.metrics.find((m) => m.label.startsWith("Road"))?.value;
  return (
    <div className="min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,42%)]">
      <article className="mx-auto w-full max-w-[46rem] space-y-11 px-4 pb-16 pt-7 sm:px-7">
        <header className="space-y-5">
          <div className="board">
            <div className="px-5 pb-4 pt-5 sm:px-7">
              <p className="text-lg font-semibold">From {p.departure}</p>
              <h1 className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6 text-[clamp(2.3rem,7vw,3.9rem)] font-black leading-[0.95] tracking-[-0.02em]">
                <span className="min-w-0 break-words">{p.destination}</span>{distance && <span className="text-[0.62em] font-extrabold tabular-nums">{distance}</span>}
              </h1>
              <p className="mt-4 border-t border-white/40 pt-3 font-semibold">{trip.header.stats.join(", ")}</p>
            </div>
          </div>
          <dl className="flex flex-wrap gap-x-9 gap-y-3">
            {trip.header.metrics.filter((m) => m.value !== distance).map((m) => <div key={m.label}><dt className="text-[0.95rem] text-muted">{m.label}</dt><dd className="text-xl font-extrabold leading-tight">{m.value}</dd></div>)}
          </dl>
          {trip.status !== "complete" && (
            <Notice tone="warning">
              <p>{TITLES[trip.status]}</p>
              {trip.suggestions.length > 0 && <p className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 font-bold">{trip.suggestions.map((s) => <Link key={s.label} className="underline underline-offset-4" href={change(p, s.changes)}>{s.label}</Link>)}</p>}
            </Notice>
          )}
          {trip.overview && <div className="text-lg">{cited(trip.overview)}</div>}
        </header>
        {live && wide === false && <section aria-label="Map and conditions" className="space-y-4">{live.map && <MapView inline data={live.map} className="h-96 overflow-hidden rounded-xl" />}<LiveDetails live={live} place={p.destination} /></section>}
        <Profile profile={trip.profile} />
        {trip.days.length > 0 && (
          <section>
            <h2 className={heading}>Day by day</h2>
            <ol>
              {trip.days.map((day) => (
                <li key={day.day} className="relative flex gap-4 pb-8 last:pb-0 sm:gap-6">
                  <span aria-hidden className="absolute bottom-0 left-[1.3rem] top-14 w-0.5 bg-ink/70 [li:last-child>&]:hidden" />
                  <Stone><span className="sr-only">Day </span>{day.day}</Stone>
                  <div className="min-w-0 pt-1.5">
                    <h3 className="text-xl font-extrabold">{day.title}</h3>
                    <ul className="mb-2.5 mt-1 flex flex-wrap gap-x-4 text-[0.97rem] text-muted">{day.chips.map((c) => <li key={c}>{commas(c.replace("📍 ", ""))}</li>)}</ul>
                    {cited(day.text)}
                  </div>
                </li>
              ))}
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
                <summary className="flex justify-between text-lg font-bold hover:text-sign">{g.topic}<span className="text-muted transition group-open:rotate-45" aria-hidden>+</span></summary>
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
            {trip.exports.map((kind) => <a key={kind} className="quiet-button" href={`/api/trips/${trip.id}/export/${kind}`} download>{EXPORTS[kind]}</a>)}
            {trip.route_url && <a className="quiet-button" href={trip.route_url} target="_blank" rel="noopener">Route in Google Maps</a>}
            <Link className="quiet-button" href={change(p)}>Change and plan again</Link>
            <DeleteButton label="Delete this trip" onDelete={async () => { if (await remove(`trips/${trip.id}`)) { reload(); router.push("/trips"); } else setProblem(true); }} />
          </div>
          {problem && <div className="mt-3"><Notice tone="error">It could not be deleted. Please try again.</Notice></div>}
        </section>
        <div className="space-y-4">
          <Sources id={sources} citations={trip.citations} passages={trip.passages} />
          {trip.notes.map((n) => <p key={n} className="text-[0.95rem] text-muted">{n}</p>)}
        </div>
      </article>
      {wide && (
        <aside aria-label="Map and conditions" className="sticky top-0 flex h-dvh flex-col border-l border-line bg-sheet">
          <MapView data={live?.map ?? null} className={live ? "h-[56%] shrink-0" : "flex-1"} />
          {live && <div className="flex-1 overflow-y-auto p-6"><LiveDetails live={live} place={p.destination} /></div>}
        </aside>
      )}
    </div>
  );
}
