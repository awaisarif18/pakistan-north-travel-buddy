"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SEATS, tripOf, type Crew, type CrewItem } from "@/lib/crew";
import { cardName } from "@/lib/kept";
import { spotOf, type Passport } from "@/lib/passport";
import { usePassport } from "@/lib/passport-store";
import { calledBy } from "@/lib/viewer";
import { CrewTruck } from "./crew-truck";
import { Offer } from "./invite";
import { Head, Paper } from "./passport-parts";
import { People } from "./people";
import { TripFields, whenOf, type TripOf } from "./trip-fields";
import { TruckSwitch } from "./truck-switch";
import { Notice } from "./ui";

const KEPT = "north-crew";
type Draft = TripOf & { called: string; person: number };

/** Starting a crew: the truck is painted while its trip is being named. A guest names it first and joins to keep it. */
export function CrewStart({ mine, name, canSignIn, urdu, crews }: { mine: Passport | null; name: string | null; canSignIn: boolean; urdu: string; crews: CrewItem[] }) {
  const router = useRouter(), { ready, member, passport } = usePassport(mine), [draft, setDraft] = useState<Draft>({ name: "", place: "hunza-valley", year: "", month: "", night: true, called: name ? calledBy(name) : "", person: mine?.person ?? 1 }), [joining, setJoining] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), started = useRef(false), box = useRef<HTMLDialogElement>(null);
  const set = (next: Partial<Draft>) => setDraft((was) => ({ ...was, ...next }));
  const make = async (d: Draft) => {
    setBusy(true); setProblem("");
    const response = await fetch("/api/crews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: d.name.trim(), place: d.place, when: whenOf(d), night: d.night, called: d.called.trim() || "A traveler", person: d.person }) }).catch(() => null), answer = await response?.json().catch(() => null);
    if (response?.ok) { try { localStorage.removeItem(KEPT); } catch { /* It was not kept. */ } router.push(`/safarnama/crew/${(answer as Crew).id}`); return; }
    setBusy(false); setProblem(answer?.error?.message ?? "That didn’t work. Check your connection and try again.");
  };
  useEffect(() => { // Once: what was being made before joining, a place that a link named, or a fresh start.
    if (!ready || started.current) return;
    started.current = true;
    const query = new URLSearchParams(location.search), place = query.get("place") ?? "", when = query.get("when") ?? "";
    let kept: Partial<Draft> = {};
    try { kept = JSON.parse(localStorage.getItem(KEPT) ?? "{}") ?? {}; } catch { /* Nothing was kept. */ }
    if (kept.place && !spotOf(kept.place)) kept = {};
    const next: Draft = { ...draft, year: String(new Date().getFullYear()), person: passport.person ?? 1, ...kept, ...(spotOf(place) && { place }), ...(/^\d{4}(-\d{2})?$/.test(when) && { year: when.slice(0, 4), month: when.slice(5) }), called: kept.called || draft.called || cardName() };
    setDraft(next);
    if (location.search) history.replaceState(null, "", "/safarnama/crew");
    if (query.has("make") && member && next.name.trim()) void make(next);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (joining) { box.current?.showModal(); box.current?.focus(); } }, [joining]);
  const start = () => { if (member) return void make(draft); try { localStorage.setItem(KEPT, JSON.stringify(draft)); } catch { /* They fill it in again. */ } setJoining(true); };
  const shown: Crew = { id: "", name: draft.name, place: draft.place, when: whenOf(draft), night: draft.night, owner: true, mine: 1, painted: 0, seats: [{ seat: 1, name: draft.called || "You", person: draft.person, face: null }] };
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-stretch">
      <div className="bg-night lg:relative"><div className="lg:sticky lg:top-0"><CrewTruck crew={shown} urdu={urdu} /></div></div>
      <Paper>
        <div className="mx-auto max-w-[36rem] px-4 pb-16 pt-6 sm:px-8 sm:pt-9">
          <TruckSwitch />
          {crews.length > 0 && (
            <section aria-labelledby="mine" className="pt-8"><Head id="mine" urdu="آپ کے ٹرک">Your trucks</Head>
              <ul className="mt-3 divide-y-2 divide-dashed divide-[#b9a77c]">{crews.map((c) => { const spot = spotOf(c.place); return <li key={c.id}><Link href={`/safarnama/crew/${c.id}`} className="group flex items-center justify-between gap-4 py-3.5"><span className="min-w-0"><span className="block truncate text-[1.2rem] font-extrabold leading-tight group-hover:underline">{c.name}</span><span className="text-[0.95rem] text-[#5b5548]">{spot && tripOf(spot, c.when)}</span></span><span className="shrink-0 text-right"><span className="block text-[1.5rem] font-black leading-none [font-stretch:122%]">{c.seats}<small className="text-[0.95rem] font-bold text-[#5b5548]"> of {SEATS}</small></span><span className="label text-[0.72rem] text-[#7d0c13]">aboard</span></span></Link></li>; })}</ul>
            </section>
          )}
          <section aria-labelledby="new" className="pt-9"><Head id="new" urdu="چلو شمال">{crews.length ? "Start another" : "Take your friends along"}</Head>
            <p className="mt-2 text-[1.05rem]">Name the trip and send the link. Up to six friends each take a window, and everyone can share the truck.</p>
            <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); start(); }}>
              <TripFields trip={draft} set={set} visits={passport.visits} />
              <label className="block"><span className="label mb-1.5 block text-[0.86rem]">Your name, in the first window</span><input className="field" value={draft.called} maxLength={40} autoComplete="given-name" placeholder="Your name" onChange={(e) => set({ called: e.target.value })} /></label>
              <People person={draft.person} pick={(person) => set({ person })} />
              {problem && <Notice tone="error">{problem}</Notice>}
              {!member && ready && !canSignIn ? <Notice>Accounts aren’t switched on here, so a truck can’t be kept.</Notice> : <button type="submit" className="solid-button w-full text-lg" disabled={!ready || busy || !draft.name.trim()}>{busy ? "Painting your truck…" : draft.name.trim() ? "Make our truck" : "Name the trip first"}</button>}
              <p className="text-[0.95rem] leading-snug text-[#5b5548]">Only people with the link can see it. You can use a photo of yourself once it’s made.</p>
            </form>
          </section>
        </div>
      </Paper>
      {joining && <dialog ref={box} tabIndex={-1} aria-labelledby="crew-join" className="invite-dialog" onClose={() => setJoining(false)} onClick={(e) => { if (e.target === box.current) box.current.close(); }}><Offer id="crew-join" moment="crew" board={draft.name.trim()} title="Your truck is ready" text="Join free to keep it and get the link for your friends. Everything you filled in comes with you." next="/safarnama/crew?make=1" close={() => box.current?.close()} /></dialog>}
    </div>
  );
}
