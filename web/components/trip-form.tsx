"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Problem, run } from "@/lib/stream";
import type { Config, Live, Preferences, Trip } from "@/lib/types";
import { markUsed } from "@/lib/handoff";
import { lookUp } from "@/lib/lookup";
import { opensAt } from "@/lib/text";
import { Limit } from "./invite";
import { LiveDetails, MapView } from "./live-panel";
import { View } from "./view";
import { useSaved } from "./saved";
import { Notice, SignInLink, useWide, Working } from "./ui";

const iso = (days: number) => new Date(Date.now() + days * 864e5).toLocaleDateString("en-CA");

export function TripForm({ config, query }: { config: Config; query: Record<string, string | string[] | undefined> }) {
  const { trip: options } = config, router = useRouter(), wide = useWide();
  const { usage, reload, viewer, canSignIn } = useSaved();
  const [preview, setPreview] = useState<{ preferences: Preferences; live: Live } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [date, setDate] = useState(() => (typeof query.start_date === "string" && /^\d{4}-\d\d-\d\d$/.test(query.start_date) && query.start_date >= iso(0) ? query.start_date : ""));
  const [stopped, setStopped] = useState<string | null>(null); // Where to come back to when the daily limit is met: this page, filled in the same way.
  const [to, setTo] = useState(() => (typeof query.destination === "string" ? query.destination : "Hunza"));
  const status = useRef<HTMLDivElement>(null);
  const one = (name: string, fallback: string, allowed?: string[]) => {
    const value = query[name];
    return typeof value === "string" && (!allowed || allowed.includes(value)) ? value : fallback;
  };
  const interests = one("interests", "Nature,Sightseeing").split(",");
  const left = usage?.trip_plan.remaining, mayJoin = canSignIn && !viewer;

  const submit = async (form: FormData) => {
    const body = {
      departure: String(form.get("departure")), destination: String(form.get("destination")), days: Number(form.get("days")),
      transport: String(form.get("transport")), budget: String(form.get("budget")), interests: form.getAll("interests").map(String),
      month: String(form.get("month") ?? "Not specified"), start_date: date || null, request_id: crypto.randomUUID(),
    };
    if (!body.interests.length) return setProblem("Choose at least one interest.");
    if (left === 0 && mayJoin) {
      const { request_id: _, start_date, ...trip } = body;
      return setStopped(`/trips?${new URLSearchParams(Object.entries({ ...trip, ...(start_date && { start_date }) }).map(([k, v]) => [k, String(v)]))}`);
    }
    setProblem(null);
    setPreview(null);
    setStep("Sending your trip…");
    requestAnimationFrame(() => status.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
    try {
      const trip = await run<Trip>("/api/trips", body, (event) => (event.name === "preview" ? setPreview(event.data) : setStep(event.data.label)));
      markUsed();
      reload();
      router.push(`/trips/${trip.id}`);
    } catch (error) {
      setStep(null);
      setPreview(null);
      reload();
      setProblem(error instanceof Problem ? error.message : "Something went wrong. Please try again.");
    }
  };

  // The trip reads as one sentence; every blank in it is an ordinary form control.
  const blank = "rounded-lg border-b-[3px] border-glow bg-glow-soft/70 px-2 py-0.5 font-bold text-ink hover:bg-glow-soft [field-sizing:content] max-w-full";
  const pick = (name: string, label: string, values: string[], fallback: string, extra: object = {}, show = (v: string) => v) => (
    <select className={`${blank} appearance-none`} name={name} aria-label={label} defaultValue={one(name, fallback, values)} {...extra}>{values.map((v) => <option key={v} value={v}>{show(v)}</option>)}</select>
  );
  const picture = lookUp(to), lower = (v: string) => v.toLowerCase();
  const days = Array.from({ length: options.max_days }, (_, i) => String(i + 1));
  return (
    <div className="mx-auto max-w-[100rem] min-[1180px]:grid min-[1180px]:grid-cols-[minmax(0,1fr)_minmax(0,44%)]">
      <div className="mx-auto w-full max-w-[50rem] px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <h1 className="display text-[clamp(2.4rem,5.4vw,4rem)]">Plan a trip</h1>
        <p className="mt-4 max-w-[36em] text-lg text-muted">Fill in the sentence. You get a day-by-day outline with the road, the weather and what to check first.</p>
        <form className="mt-9" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
          <fieldset disabled={!!step} className="space-y-9 disabled:opacity-60">
            <datalist id="places">{options.places.map((p) => <option key={p} value={p} />)}</datalist>
            <div className="text-[clamp(1.4rem,2.9vw,2rem)] font-semibold leading-[1.85]">
              I’m going from <input className={`${blank} min-w-28`} name="departure" aria-label="Starting from" list="places" required maxLength={80} autoComplete="off" defaultValue={one("departure", "Islamabad")} />{" "}
              to <input className={`${blank} min-w-24`} name="destination" aria-label="Destination" list="places" required maxLength={80} autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} />{" "}
              for {pick("days", "Days", days, "6", {}, (d) => `${d} ${d === "1" ? "day" : "days"}`)}, there and back,{" "}
              {date ? <>starting <span className="font-bold">{new Date(`${date}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</span></> : <>in {pick("month", "Month", options.months, options.months[0]!, {}, (m) => (m === "Not specified" ? "any month" : m))}</>},{" "}
              by {pick("transport", "How you’ll travel", options.transport, "Car", {}, lower)}, on a {pick("budget", "Spending", options.budgets, "Mid-range", {}, lower)} budget.
            </div>
            <fieldset>
              <legend className="mb-2.5 text-lg font-bold">What you’re after</legend>
              <div className="flex flex-wrap gap-2">
                {options.interests.map((v) => (
                  <label key={v} className="rounded-xl border-[1.5px] border-line bg-white px-4 py-2 font-semibold hover:border-ink has-checked:border-night has-checked:bg-night has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-glow">
                    <input type="checkbox" name="interests" value={v} defaultChecked={interests.includes(v)} className="sr-only" />{v}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block max-w-64"><span className="mb-1.5 block text-lg font-bold">Start date, if you know it</span>
              <input className="field" type="date" min={iso(0)} max={iso(365)} value={date} onChange={(e) => setDate(e.target.value)} />
              <span className="mt-1.5 block text-[0.95rem] text-muted">Within a week, you also get the forecast for each day.</span>
            </label>
            {!step && <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button className="solid-button min-h-14 px-8 text-xl" disabled={left === 0 && !mayJoin}>Plan this trip</button>
              <p className="text-[0.97rem] text-muted">{left === 0 && mayJoin ? <>No trips left today. <SignInLink className="link">Sign up to plan more</SignInLink>, or come back {opensAt(usage!.trip_plan.next_at)}.</> : left === 0 ? `No trips left today. You can plan again ${opensAt(usage!.trip_plan.next_at)}.` : left === undefined ? "" : `${left} ${left === 1 ? "trip" : "trips"} left today.`}</p>
            </div>}
          </fieldset>
        </form>
        <div ref={status} className="mt-6">
          {problem && <Notice tone="error">{problem}</Notice>}
          {step && <Working label={step} />}
          {preview && wide === false && <div className="mt-5 space-y-4">{preview.live.map && <MapView inline data={preview.live.map} className="h-80 overflow-hidden rounded-2xl" />}<LiveDetails live={preview.live} /></div>}
        </div>
      </div>
      {wide && (
        <aside aria-label={preview ? "Map" : "Your destination"} className="sticky top-0 h-dvh p-4 pl-0">
          <div className="card flex h-full flex-col overflow-hidden">
            {!preview && picture?.drawn
              ? <View key={picture.slug} slug={picture.slug} peaks={picture.drawn.peaks} sky={picture.drawn.light} eager className="arrive h-full"><p className="display absolute left-8 top-8 max-w-[9ch] text-[clamp(2.4rem,4vw,3.8rem)] text-white">{to}</p><p className="absolute bottom-4 right-5 rounded-md bg-night-deep/60 px-2.5 py-1 text-[0.85rem] font-medium text-white">{picture.drawn.words}</p></View>
              : <MapView data={preview?.live.map ?? null} className={preview ? "h-[54%] shrink-0" : "flex-1"} />}
            {preview && <div className="arrive flex-1 overflow-y-auto p-6"><LiveDetails live={preview.live} place={preview.preferences.destination} /></div>}
          </div>
        </aside>
      )}
      {stopped && <Limit moment="trips" kept wait={opensAt(usage!.trip_plan.next_at)} next={stopped} close={() => setStopped(null)} />}
    </div>
  );
}
