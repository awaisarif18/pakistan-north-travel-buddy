"use client";
import { useEffect, useRef, useState } from "react";

type Totals = { questions: number; trips: number; since: string };
const n = (value: number) => Math.round(value).toLocaleString("en");

/** How much the guide has been used. The numbers count up once, when they come into view; without them nothing is shown. */
export function Counter() {
  const box = useRef<HTMLDListElement>(null), [totals, setTotals] = useState<Totals | null>(null), [part, setPart] = useState(0);
  useEffect(() => { fetch("/api/stats").then((r) => (r.ok ? r.json() : null)).then(setTotals, () => {}); }, []);
  useEffect(() => {
    if (!totals || !box.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setPart(1);
    let frame = 0;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      watch.disconnect();
      const began = performance.now();
      const step = (now: number) => { const t = Math.min(1, (now - began) / 1400); setPart(1 - (1 - t) ** 3); if (t < 1) frame = requestAnimationFrame(step); };
      frame = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    watch.observe(box.current);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, [totals]);
  const since = totals && new Date(`${totals.since}T12:00`).toLocaleDateString("en", { month: "long", year: "numeric" });
  return (
    <dl ref={box} className={`flex min-h-24 flex-wrap items-end gap-x-14 gap-y-5 transition-opacity duration-500 ${totals ? "" : "opacity-0"}`} aria-hidden={!totals}>
      {([["questions answered", totals?.questions], ["trips planned", totals?.trips]] as const).map(([label, value]) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="mt-1.5 text-lg text-muted">{label}</dt>
          <dd className="display text-[clamp(2.8rem,6vw,4.4rem)] text-ink"><span aria-hidden>{n((value ?? 0) * part)}</span><span className="sr-only">{n(value ?? 0)}</span></dd>
        </div>
      ))}
      {since && <p className="pb-1 text-muted">since {since}</p>}
    </dl>
  );
}
