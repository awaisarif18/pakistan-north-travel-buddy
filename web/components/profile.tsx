import type { Trip } from "@/lib/types";

const W = 640, H = 190, TOP = 34, FLOOR = 150, SIDE = 34;

/** The highest place each day names; going up too fast is what makes people ill. */
export function Profile({ profile }: { profile: Trip["profile"] }) {
  if (!profile) return null;
  const { stops, passes } = profile;
  const high = Math.max(3200, ...stops.map((s) => s.metres));
  const x = (i: number) => SIDE + (i * (W - 2 * SIDE)) / (stops.length - 1);
  const y = (m: number) => FLOOR - (m / high) * (FLOOR - TOP);
  const ridge = stops.map((s, i) => `${x(i)},${y(s.metres)}`).join(" L");
  const top = stops.reduce((a, b) => (b.metres > a.metres ? b : a));
  return (
    <figure>
      <figcaption className="font-bold">How high each day takes you: up to about {top.metres.toLocaleString("en")} m, at {top.place}</figcaption>
      <div className="mt-2 overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[30rem]" role="img" aria-label={stops.map((s) => `${s.label}, ${s.place}, about ${s.metres} metres`).join("; ")}>
          <path d={`M${x(0)},${FLOOR} L${ridge} L${x(stops.length - 1)},${FLOOR}Z`} fill="var(--color-sign-soft)" />
          <line x1={SIDE} x2={W - SIDE} y1={y(3000)} y2={y(3000)} stroke="var(--color-route)" strokeDasharray="3 4" />
          <text x={SIDE} y={y(3000) - 6} fontSize="12" fontWeight="600" fill="var(--color-route)">3,000 m: climb slowly from here</text>
          <path d={`M${ridge}`} fill="none" stroke="var(--color-sign)" strokeWidth="3" strokeLinejoin="round" />
          {stops.map((s, i) => (
            <g key={i} textAnchor="middle" fontSize="12">
              <circle cx={x(i)} cy={y(s.metres)} r="5" fill="var(--color-stone)" stroke="var(--color-ink)" strokeWidth="2" />
              <text x={x(i)} y={y(s.metres) - 11} fontWeight="700" fill="var(--color-ink)" stroke="var(--color-sheet)" strokeWidth="4" paintOrder="stroke">{s.metres.toLocaleString("en")}</text>
              <text x={x(i)} y={FLOOR + 17} fontWeight="700" fill="var(--color-ink)">{s.label}</text>
              <text x={x(i)} y={FLOOR + 32} fill="var(--color-muted)">{s.place.length > 13 ? `${s.place.slice(0, 12)}…` : s.place}</text>
            </g>
          ))}
        </svg>
      </div>
      {passes.map((p) => <p key={p.name} className="mt-1 font-semibold">The road also crosses {p.name} at about {p.metres.toLocaleString("en")} m.</p>)}
    </figure>
  );
}
