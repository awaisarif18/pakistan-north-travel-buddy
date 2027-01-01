"use client";
import { NAME_ROOM } from "@/lib/crew";
import { regions, spots, type Passport } from "@/lib/passport";
import { MONTHS } from "@/lib/season";

export type TripOf = { name: string; place: string; year: string; month: string; night: boolean };
const IDEAS = ["Bas 5 Minute Aur", "Chai Pe Ruko", "Signal Nahi Hai", "Chalo Shumal"];
export const whenOf = (t: TripOf) => (t.year ? (t.month ? `${t.year}-${t.month}` : t.year) : null);

/** What a crew's trip is called, where it goes, and when. */
export function TripFields({ trip, set, visits = {} }: { trip: TripOf; set: (next: Partial<TripOf>) => void; visits?: Passport["visits"] }) {
  const now = new Date().getFullYear(), been = spots.filter((p) => p.slug in visits);
  return (
    <>
      <div>
        <label className="block"><span className="label mb-1.5 block text-[0.86rem]">What is the trip called?</span><input className="field text-lg font-bold" value={trip.name} maxLength={NAME_ROOM} placeholder="Bas 5 Minute Aur" onChange={(e) => set({ name: e.target.value })} /></label>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Ideas for a name">{IDEAS.map((idea) => <button key={idea} type="button" className="chip min-h-9 px-3 text-[0.92rem]" onClick={() => set({ name: idea })}>{idea}</button>)}</div>
      </div>
      <label className="block"><span className="label mb-1.5 block text-[0.86rem]">Where to?</span>
        <select className="field" value={trip.place} onChange={(e) => set({ place: e.target.value })}>{been.length > 0 && <optgroup label="Places you’ve painted">{been.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</optgroup>}{regions.map((r) => <optgroup key={r.slug} label={r.name}>{spots.filter((p) => p.region === r.slug && !(p.slug in visits)).map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</optgroup>)}</select>
      </label>
      <fieldset><legend className="label mb-1.5 text-[0.86rem]">When? <span className="normal-case tracking-normal text-muted">If you know</span></legend>
        <div className="grid grid-cols-2 gap-2">
          <select className="field" aria-label="Year" value={trip.year} onChange={(e) => set({ year: e.target.value })}><option value="">No year</option>{Array.from({ length: 32 }, (_, i) => String(now + 1 - i)).map((y) => <option key={y}>{y}</option>)}</select>
          <select className="field" aria-label="Month" value={trip.month} disabled={!trip.year} onChange={(e) => set({ month: e.target.value })}><option value="">Any month</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}</select>
        </div>
      </fieldset>
      <fieldset><legend className="label mb-1.5 text-[0.86rem]">Light</legend><div className="grid grid-cols-2 gap-2">{([["Dusk", true], ["Day", false]] as const).map(([label, night]) => <label key={label} className="chip"><input type="radio" name="crew-light" className="sr-only" checked={trip.night === night} onChange={() => set({ night })} />{label}</label>)}</div></fieldset>
    </>
  );
}
