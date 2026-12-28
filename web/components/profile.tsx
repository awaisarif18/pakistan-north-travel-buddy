import type { Trip } from "@/lib/types";

const W = 720, H = 250, TOP = 58, FLOOR = 196, SIDE = 46;
const n = (metres: number) => metres.toLocaleString("en");

/** The highest place each day names, printed like the road on the front page. Going up too fast is what makes people ill. */
export function Profile({ profile }: { profile: Trip["profile"] }) {
  if (!profile) return null;
  const { stops, passes } = profile;
  const high = Math.max(3400, ...stops.map((s) => s.metres));
  const x = (i: number) => SIDE + (i * (W - 2 * SIDE)) / (stops.length - 1), y = (m: number) => FLOOR - (m / high) * (FLOOR - TOP);
  const ridge = [`0,${y(stops[0]!.metres)}`, ...stops.map((s, i) => `${x(i)},${y(s.metres)}`), `${W},${y(stops.at(-1)!.metres)}`].join(" L");
  const top = stops.reduce((a, b) => (b.metres > a.metres ? b : a));
  return (
    <figure>
      <figcaption><span className="display block text-[clamp(1.6rem,3vw,2.1rem)]">How high you’ll go</span><span className="mt-2 block text-lg text-muted">Up to about {n(top.metres)} m, at {top.place}.</span></figcaption>
      <div className="mt-4 overflow-x-auto rounded-2xl">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[34rem]" role="img" aria-label={stops.map((s) => `${s.label}, ${s.place}, about ${s.metres} metres`).join("; ")}>
          <defs>
            <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#28476f" /><stop offset="0.55" stopColor="#a38a9f" /><stop offset="0.85" stopColor="#fbcb98" /></linearGradient>
            <clipPath id="climb"><path d={`M0,${H} L${ridge} L${W},${H}Z`} /></clipPath>
          </defs>
          <rect width={W} height={H} fill="url(#dusk)" />
          <g clipPath="url(#climb)"><rect width={W} height={H} fill="#e58e62" /><rect y={y(3000)} width={W} height={H} fill="#a4615c" /><rect y={y(2000)} width={W} height={H} fill="#3f4668" /><rect y={y(900)} width={W} height={H} fill="#1b3547" /></g>
          <line x1="0" x2={W} y1={y(3000)} y2={y(3000)} stroke="#fff" strokeDasharray="2 5" />
          <text x={W - 8} y={y(3000) - 6} textAnchor="end" fontSize="12" fontWeight="600" fill="#fff">3,000 m: climb slowly from here</text>
          {stops.map((s, i) => (
            <g key={i} textAnchor="middle" fill="#fff">
              <circle cx={x(i)} cy={y(s.metres)} r="6" fill="#f39a64" stroke="#13233f" strokeWidth="2.5" />
              <text x={x(i)} y={y(s.metres) - 13} fontSize="14" fontWeight="750" stroke="#28476f" strokeWidth="3.5" strokeOpacity="0.55" paintOrder="stroke">{n(s.metres)}</text>
              <text x={x(i)} y={H - 25} fontSize="13" fontWeight="750">{s.label}</text>
              <text x={x(i)} y={H - 9} fontSize="12.5">{s.place.length > 14 ? `${s.place.slice(0, 13)}…` : s.place}</text>
            </g>
          ))}
        </svg>
      </div>
      {passes.map((p) => <p key={p.name} className="mt-3 font-semibold">The road also crosses {p.name} at about {n(p.metres)} m.</p>)}
    </figure>
  );
}
