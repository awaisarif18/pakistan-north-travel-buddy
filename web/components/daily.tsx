"use client";
import { useState } from "react";

export type Day = { day: string; questions: number; trips: number; signups: number; people: number; failed: number; busy: number };
const H = 120;
const date = (day: string) => new Date(`${day}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** One measure over the last days, on its own scale. Point at a day, or step through with the arrow keys, for its number. */
export function Daily({ title, days, of }: { title: string; days: Day[]; of: "questions" | "trips" | "signups" }) {
  const [at, setAt] = useState<number | null>(null);
  const values = days.map((d) => d[of]), sum = values.reduce((a, b) => a + b, 0), top = Math.max(...values);
  const ceiling = Math.max(4, top <= 10 ? Math.ceil(top / 2) * 2 : Math.ceil(top / 10) * 10);
  const shown = at === null ? null : days[at]!;
  return (
    <figure className="card p-5 sm:p-6">
      <figcaption className="flex items-baseline justify-between gap-4"><span className="text-lg font-bold">{title}</span><span className="text-muted" aria-live="polite">{shown ? <><strong className="text-ink">{shown[of]}</strong> on {date(shown.day)}</> : <><strong className="text-ink">{sum}</strong> in {days.length} days</>}</span></figcaption>
      <div className="relative mt-4 pl-7" onMouseLeave={() => setAt(null)}>
        {[ceiling, ceiling / 2, 0].map((tick) => <div key={tick} className="absolute inset-x-0 flex items-center gap-1.5 text-[0.75rem] leading-none text-muted" style={{ top: H - (tick / ceiling) * H - 5 }}><span className="w-5 text-right tabular-nums">{tick}</span><span className={`h-px flex-1 ${tick ? "bg-line/70" : "bg-muted/60"}`} /></div>)}
        <div role="img" tabIndex={0} aria-label={`${title}: ${sum} in the last ${days.length} days, at most ${top} in one day`} className="relative flex rounded" style={{ height: H }}
          onBlur={() => setAt(null)} onKeyDown={(e) => { const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (step) { e.preventDefault(); setAt((i) => Math.min(days.length - 1, Math.max(0, (i ?? days.length) + step))); } }}>
          {days.map((d, i) => <div key={d.day} className="flex h-full flex-1 items-end px-px" onMouseEnter={() => setAt(i)}><div className={`mx-auto w-full max-w-5 rounded-t ${at === i ? "bg-ember" : "bg-valley"}`} style={{ height: d[of] ? Math.max(3, (d[of] / ceiling) * H) : 0 }} /></div>)}
        </div>
        <div className="mt-2 flex justify-between text-[0.8rem] text-muted"><span>{date(days[0]!.day)}</span><span>Today</span></div>
      </div>
    </figure>
  );
}
