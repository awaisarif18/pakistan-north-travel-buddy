"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Problem, run } from "@/lib/stream";
import type { Config, Live, Preferences, Trip } from "@/lib/types";
import { LiveDetails, MapView } from "./live-panel";
import { useSaved } from "./saved";
import { Notice, SignInLink, useWide, Working } from "./ui";

const iso = (days: number) => new Date(Date.now() + days * 864e5).toLocaleDateString("en-CA");

export function TripForm({ config, query }: { config: Config; query: Record<string, string | string[] | undefined> }) {
  const { trip: options } = config, router = useRouter(), wide = useWide();
  const { usage, reload, viewer, canSignIn } = useSaved();
  const [preview, setPreview] = useState<{ preferences: Preferences; live: Live } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const status = useRef<HTMLDivElement>(null);
  const one = (name: string, fallback: string, allowed?: string[]) => {
    const value = query[name];
    return typeof value === "string" && (!allowed || allowed.includes(value)) ? value : fallback;
  };
  const interests = one("interests", "Nature,Sightseeing").split(",");
  const left = usage?.trip_plan.remaining;

  const submit = async (form: FormData) => {
    const body = {
      departure: String(form.get("departure")), destination: String(form.get("destination")), days: Number(form.get("days")),
      transport: String(form.get("transport")), budget: String(form.get("budget")), interests: form.getAll("interests").map(String),
      month: String(form.get("month") ?? "Not specified"), start_date: date || null, request_id: crypto.randomUUID(),
    };
    if (!body.interests.length) return setProblem("Choose at least one interest.");
    setProblem(null);
    setPreview(null);
    setStep("Sending your trip…");
    requestAnimationFrame(() => status.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
    try {
      const trip = await run<Trip>("/api/trips", body, (event) => (event.name === "preview" ? setPreview(event.data) : setStep(event.data.label)));
      reload();
      router.push(`/trips/${trip.id}`);
    } catch (error) {
      setStep(null);
      setPreview(null);
      reload();
      setProblem(error instanceof Problem ? error.message : "Something went wrong. Please try again.");
    }
  };

  const choice = (name: string, label: string, values: string[], fallback: string) => (
    <fieldset>
      <legend className="mb-1.5 font-bold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {values.map((v) => (
          <label key={v} className="rounded-md border-[1.5px] border-line bg-white px-3.5 pb-1.5 pt-2.5 font-semibold leading-tight hover:border-sign has-checked:border-sign has-checked:bg-sign has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-stone">
            <input type="radio" name={name} value={v} defaultChecked={v === one(name, fallback, values)} className="sr-only" />{v}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const place = (name: "departure" | "destination", label: string, fallback: string) => (
    <label className="block"><span className="mb-1.5 block font-bold">{label}</span>
      <input className="field text-lg font-semibold" name={name} list="places" required maxLength={80} autoComplete="off" defaultValue={one(name, fallback)} />
    </label>
  );
  return (
    <div className="min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,42%)]">
      <div className="mx-auto w-full max-w-[46rem] px-4 pb-14 pt-7 sm:px-7">
        <h1 className="text-[clamp(2.2rem,5vw,3.1rem)] font-black leading-none tracking-[-0.02em]">Plan a trip</h1>
        <p className="mt-3 max-w-[36em] text-lg text-muted">You get a day-by-day outline from the guide, with the road, the weather and what to check first. Days include the drive there and back.</p>
        <form className="mt-8" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
          <fieldset disabled={!!step} className="space-y-7 disabled:opacity-60">
            <datalist id="places">{options.places.map((p) => <option key={p} value={p} />)}</datalist>
            <div className="grid gap-5 sm:grid-cols-2">{place("departure", "From", "Islamabad")}{place("destination", "To", "Hunza")}</div>
            <div className="grid gap-5 sm:grid-cols-3">
              <label className="block"><span className="mb-1.5 block font-bold">Days</span>
                <select className="field" name="days" defaultValue={one("days", "6")}>{Array.from({ length: options.max_days }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
              </label>
              <label className="block"><span className="mb-1.5 block font-bold">Month</span>
                <select className="field disabled:bg-ground" name="month" disabled={!!date} defaultValue={one("month", options.months[0]!, options.months)}>{options.months.map((m) => <option key={m}>{m}</option>)}</select>
              </label>
              <label className="block"><span className="mb-1.5 block font-bold">Or a start date</span>
                <input className="field" type="date" min={iso(0)} max={iso(365)} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
            </div>
            {choice("transport", "How you’ll travel", options.transport, "Car")}
            {choice("budget", "Spending", options.budgets, "Mid-range")}
            <fieldset>
              <legend className="mb-1.5 font-bold">What you’re after</legend>
              <div className="flex flex-wrap gap-2">
                {options.interests.map((v) => (
                  <label key={v} className="rounded-md border-[1.5px] border-line bg-white px-3.5 pb-1.5 pt-2.5 font-semibold leading-tight hover:border-sign has-checked:border-sign has-checked:bg-sign has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-stone">
                    <input type="checkbox" name="interests" value={v} defaultChecked={interests.includes(v)} className="sr-only" />{v}
                  </label>
                ))}
              </div>
            </fieldset>
            {!step && <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button className="solid-button text-lg" disabled={left === 0}>Plan this trip</button>
              <p className="text-[0.97rem] text-muted">{left === 0 && canSignIn && !viewer ? <>No trips left this hour. <SignInLink className="font-bold text-ink underline underline-offset-4">Sign in to plan more</SignInLink>, or wait a little.</> : left === 0 ? "No trips left this hour. Try again a little later." : left === undefined ? "" : `${left} ${left === 1 ? "trip" : "trips"} left this hour.`}</p>
            </div>}
          </fieldset>
        </form>
        <div ref={status} className="mt-6">
          {problem && <Notice tone="error">{problem}</Notice>}
          {step && <Working label={step} />}
          {preview && wide === false && <div className="mt-5 space-y-4">{preview.live.map && <MapView inline data={preview.live.map} className="h-80 overflow-hidden rounded-xl" />}<LiveDetails live={preview.live} /></div>}
        </div>
      </div>
      {wide && (
        <aside aria-label="Map" className="sticky top-0 flex h-dvh flex-col border-l border-line bg-sheet">
          <MapView data={preview?.live.map ?? null} className={preview ? "h-[52%] shrink-0" : "flex-1"} />
          {preview && <div className="arrive flex-1 overflow-y-auto p-6"><LiveDetails live={preview.live} place={preview.preferences.destination} /></div>}
        </aside>
      )}
    </div>
  );
}
