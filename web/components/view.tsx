export type Peak = { name: string; x: number; y: number };

// The top of each printed sky, to carry on above the picture where a title needs room.
const TOP: Record<string, string> = { dawn: "#28476f", day: "#1c6189", dusk: "#1b355a", moon: "#0c1a33" };

/** The drawn view from a place. It fills its box; children lie on top. With `sky` (the view's light) it opens a page: the
 *  picture sits lower and its top is darkened, so a title is always on sky and never on snow. */
export function View({ slug, peaks = [], alt = "", eager = false, small = false, focus = 0.5, sky, className = "", children }: {
  slug: string; peaks?: Peak[]; alt?: string; eager?: boolean; small?: boolean; focus?: number; sky?: string; className?: string; children?: React.ReactNode;
}) {
  return (
    <div className={`view ${className}`} style={sky ? { background: TOP[sky] } : undefined}>
      <div className="view-frame" style={{ "--ratio": 2, "--focus": focus, ...(sky && { translate: "0 17%" }) } as React.CSSProperties}>
        {/* Already sized and compressed (tools/build_views.py), so Next's image service has nothing to add. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/views/${slug}${small ? "-small" : ""}.webp`} alt={alt} width={small ? 640 : 1600} height={small ? 320 : 800} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />
        {peaks.map((p) => <span key={p.name} className="peak" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{p.name}</span>)}
      </div>
      {sky && <div className="absolute inset-0 bg-linear-to-b from-night-deep/45 via-night-deep/30 via-35% to-transparent to-65%" />}
      {children}
    </div>
  );
}
