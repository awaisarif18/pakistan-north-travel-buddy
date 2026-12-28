"use client";
import dynamic from "next/dynamic";
import type { Listing, Live, Weather } from "@/lib/types";
import { commas } from "@/lib/text";
import { Notice } from "./ui";

export const MapView = dynamic(() => import("./map-view").then((m) => m.MapView), { ssr: false });
const KINDS: Record<string, string> = { fuel: "Fuel", stay: "Places to stay", food: "Food", sight: "Sights", nature: "Nature", place: "Other" };
const degrees = (value: number | null) => (value === null ? "–" : `${Math.round(value) + 0}°`);

export function WeatherCard({ weather }: { weather: Weather }) {
  if (weather.kind === "normals")
    return (
      <section>
        <h3 className="text-lg font-bold">Typical {weather.month} near {weather.place}</h3>
        <p>About {degrees(weather.max)}C by day and {degrees(weather.min)}C at night.</p>
        <p className="text-[0.92rem] text-muted">Average of {weather.years}, not a forecast. Mountain nights are often colder.</p>
      </section>
    );
  const { current: now } = weather;
  return (
    <section>
      <h3 className="text-lg font-bold">{weather.place} now: {degrees(now.temp)}C, {now.text.toLowerCase()}</h3>
      <p className="text-[0.95rem] text-muted">Feels like {degrees(now.feels)}C. Wind {Math.round(now.wind ?? 0)} km/h. Sun {weather.sunrise} to {weather.sunset}.</p>
      <ol className="mt-3 grid grid-cols-7 text-center text-[0.92rem] leading-snug">
        {weather.days.map((day) => (
          <li key={day.date} className="border-l border-line first:border-0">
            <span className="block font-semibold">{day.weekday}</span>
            <span className="block text-xl" aria-hidden>{day.icon}</span>
            <span className="block font-bold">{degrees(day.max)}</span>
            <span className="block text-muted">{degrees(day.min)}</span>
            <span className="block text-[0.82rem] text-muted">{day.rain_chance === null ? "" : `${day.rain_chance}%`}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[0.88rem] text-muted">Day high, night low, chance of rain or snow. A forecast, not a road report.</p>
    </section>
  );
}

function Places({ title, places }: { title: string; places: Listing[] }) {
  if (!places.length) return null;
  const groups = Object.entries(Object.groupBy(places, (p) => p.kind));
  return (
    <details className="group border-t border-line pt-3">
      <summary className="flex items-center justify-between font-bold hover:text-ember">{title}<span className="text-muted transition group-open:rotate-45" aria-hidden>+</span></summary>
      <p className="mt-1 text-[0.92rem] text-muted">Names from OpenStreetMap, not checked by us. Confirm opening and prices locally.</p>
      {groups.map(([kind, rows]) => (
        <div key={kind} className="mt-3">
          <h4 className="font-semibold">{KINDS[kind] ?? KINDS.place}</h4>
          <ul className="mt-0.5 space-y-0.5">
            {rows!.slice(0, 12).map((p, i) => (
              <li key={i} className="flex justify-between gap-3">
                <a href={p.url} target="_blank" rel="noopener" className="truncate underline decoration-line underline-offset-4 hover:decoration-glow">{p.name}</a>
                {p.km !== undefined && <span className="shrink-0 font-mono text-[0.92rem] text-muted">km {p.km}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}

export function LiveDetails({ live, place }: { live: Live; place?: string }) {
  return (
    <div className="space-y-4">
      {live.facts.length > 0 && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 font-bold">
          {live.facts.map((f) => <li key={f.text}><span aria-hidden className="mr-1.5">{f.icon}</span>{commas(f.text)}</li>)}
        </ul>
      )}
      {live.notes.map((n) => (n.tone === "caption" ? <p key={n.text} className="text-[0.95rem] leading-snug text-muted">{n.text}</p> : <Notice key={n.text} tone={n.tone}>{n.text}</Notice>))}
      {live.weather && <WeatherCard weather={live.weather} />}
      <Places title="Stops along the road" places={live.listings.route} />
      <Places title={place ? `Near ${place}` : "Nearby"} places={live.listings.destination} />
      {live.directions && <a href={live.directions.url} target="_blank" rel="noopener" className="quiet-button">{live.directions.label}</a>}
      {(live.credits.geoapify || live.credits.open_meteo) && (
        <p className="text-[0.85rem] text-muted">
          {live.credits.geoapify && <>Powered by <a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a>, © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors. </>}
          {live.credits.open_meteo && <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a>}
        </p>
      )}
    </div>
  );
}
