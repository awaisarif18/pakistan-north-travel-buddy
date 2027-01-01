"use client";
import { PEOPLE, personOf } from "@/lib/north-map";

/** The painted travelers, for anyone who would rather not show their own face. */
export function People({ person, pick }: { person: number; pick: (person: number) => void }) {
  return (
    <fieldset>
      <legend className="sr-only">Who are you on your passport?</legend>
      <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6">
        {PEOPLE.map((words, i) => (
          <label key={words} className="relative block cursor-pointer overflow-hidden rounded-full ring-offset-2 has-checked:ring-4 has-checked:ring-glow has-focus-visible:outline-3 has-focus-visible:outline-night">
            <input type="radio" name="person" className="absolute inset-0 opacity-0" checked={person === i + 1} onChange={() => pick(i + 1)} aria-label={words} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={personOf(i + 1)} alt="" loading="lazy" className="block aspect-square w-full" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
