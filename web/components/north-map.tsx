"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { canvasOf, INKS, mapArt, reach, SHAPE, splash, stampOf, type Art } from "@/lib/north-map";
import { FIRST, placesOf, spots, type Spot } from "@/lib/passport";

const SPREAD = 900, LAND = 190, HOLD = 1500, MOST = 6; // How long the paint spreads, when the stamp lands, when it is gone, and how close the map goes.
const NEAR = 26; // A tap this close to a place means that place.
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t: number) => 1 - (1 - t) ** 3;

/** A rubber stamp in its own ink, or still in pencil. */
export function Stamp({ spot, pencil = false, small = false, className = "", style }: { spot: Spot; pencil?: boolean; small?: boolean; className?: string; style?: CSSProperties }) {
  return <span aria-hidden className={`stamp ${pencil ? "stamp-pencil" : ""} ${className}`} style={{ "--stamp": `url(${stampOf(spot.slug, small)})`, "--ink": INKS[spot.ink], rotate: `${spot.tilt}deg`, ...style } as CSSProperties} />;
}

type Label = { spot: Spot; side: "right" | "left" | "top" | "bottom" };
/** Names only where they fit: never over each other, over a dot of a painted place, or outside the map. Best-known places first. */
function namesThatFit(painted: Spot[], width: number, zoom: number): Label[] {
  const rank = new Map(FIRST.map((slug, i) => [slug, i])), at = (s: Spot) => [s.x * width * zoom, s.y * width * SHAPE * zoom] as const;
  const taken = painted.map((s) => { const [x, y] = at(s); return [x - 6, y - 6, x + 6, y + 6]; }), out: Label[] = [];
  for (const spot of [...painted].sort((a, b) => (rank.get(a.slug) ?? 99) - (rank.get(b.slug) ?? 99))) {
    const [x, y] = at(spot), w = spot.short.length * 6.7 + 14, h = 20;
    const tries: [Label["side"], number, number][] = [["right", x + 9, y - h / 2], ["left", x - 9 - w, y - h / 2], ["top", x - w / 2, y - 9 - h], ["bottom", x - w / 2, y + 9]];
    const free = tries.find(([, l, t]) => l > 2 && t > 2 && l + w < width * zoom - 2 && t + h < width * SHAPE * zoom - 2 && !taken.some(([a, b, c, d]) => l < c! && l + w > a! && t < d! && t + h > b!));
    if (free) { out.push({ spot, side: free[0] }); taken.push([free[1], free[2], free[1] + w, free[2] + h]); }
  }
  return out;
}

/**
 * The map of the north. Ticked places are painted, the rest is pencil; a new one is stamped down and its paint spreads.
 * `onToggle` lets people tap a place and tick it. Without it the map is only to look at.
 */
export function NorthMap({ painted, onToggle, label, children, lively = true }: { painted: string[]; onToggle?: (slug: string) => void; label: string; children?: React.ReactNode; lively?: boolean }) {
  const box = useRef<HTMLDivElement>(null), table = useRef<HTMLDivElement>(null), paper = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<{ show: (slugs: string[]) => void } | null>(null), view = useRef({ zoom: 1, x: 0, y: 0 });
  const [width, setWidth] = useState(0), [zoom, setZoom] = useState(1), [picked, setPicked] = useState<Spot | null>(null), [landing, setLanding] = useState<{ spot: Spot; n: number } | null>(null), [failed, setFailed] = useState(false);
  const places = useMemo(() => placesOf(painted), [painted]), latest = useRef(painted);

  useEffect(() => {
    latest.current = painted;
    engine.current?.show(painted);
  }, [painted]);

  useEffect(() => { // The painter. Finished places are kept in one picture, so a frame only draws what still spreads.
    let gone = false, frame = 0;
    const c = canvas.current!, wide = box.current!.clientWidth * Math.min(2, devicePixelRatio) > 1150 ? 1600 : 1080;
    const start = (art: Art) => {
      const done = canvasOf(art.width, art.height), d = done.getContext("2d")!, g = c.getContext("2d")!;
      let shown: string[] = [], spreading: { spot: Spot; from: number }[] = [], first = true, all = true;
      c.width = art.width; c.height = art.height;
      const whole = (list: Spot[]) => { d.drawImage(art.sketch, 0, 0); list.forEach((s) => splash(d, art, s)); };
      const draw = (now: number) => {
        frame = 0;
        const moving = spreading.filter((s) => now - s.from < SPREAD), touched = spreading;
        spreading.filter((s) => now - s.from >= SPREAD).forEach((s) => splash(d, art, s.spot));
        spreading = moving;
        if (all) g.drawImage(done, 0, 0);
        else for (const { spot } of touched) { const [x, y, side] = reach(art, spot); g.drawImage(done, x, y, side, side, x, y, side, side); } // Only where paint is moving: the rest is already there.
        all = false;
        moving.forEach((s) => splash(g, art, s.spot, ease(Math.max(0, (now - s.from) / SPREAD))));
        if (moving.length) frame = requestAnimationFrame(draw);
      };
      const show = (slugs: string[]) => {
        const added = placesOf(slugs.filter((s) => !shown.includes(s))), removed = shown.some((s) => !slugs.includes(s)), now = performance.now(), still = calm();
        if (removed) { whole(placesOf(slugs.filter((s) => shown.includes(s)))); spreading = []; all = true; }
        if (still) { added.forEach((s) => splash(d, art, s)); all = true; }
        else spreading.push(...added.map((spot, i) => ({ spot, from: now + (first ? Math.min(i * 55, (i / added.length) * 1100) : LAND) })));
        if (!first && added.length === 1 && lively && !still) setLanding({ spot: added[0]!, n: now });
        shown = slugs; first = false;
        frame ||= requestAnimationFrame(draw);
      };
      whole([]);
      engine.current = { show };
      show(latest.current);
    };
    const begin = () => mapArt(wide).then((art) => { if (!gone) start(art); }, () => !gone && setFailed(true));
    const near = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) { near.disconnect(); void begin(); } }, { rootMargin: "300px" });
    near.observe(box.current!);
    const size = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    size.observe(box.current!);
    return () => { gone = true; near.disconnect(); size.disconnect(); cancelAnimationFrame(frame); engine.current = null; };
  }, [lively]);

  useEffect(() => {
    if (!landing) return;
    table.current!.animate([{ transform: "none" }, { transform: "translate(1px, 4px)" }, { transform: "translate(-1px, -2px)" }, { transform: "none" }], { duration: 170, delay: LAND - 20 });
    const timer = setTimeout(() => setLanding(null), HOLD);
    return () => clearTimeout(timer);
  }, [landing]);

  // Pinch, drag and double tap. At rest one finger scrolls the page as usual.
  const go = (next: { zoom: number; x: number; y: number }, glide = false) => {
    const el = box.current!, z = Math.min(MOST, Math.max(1, next.zoom)), w = el.clientWidth, h = el.clientHeight;
    view.current = { zoom: z, x: Math.min(0, Math.max(w - w * z, next.x)), y: Math.min(0, Math.max(h - h * z, next.y)) };
    const p = paper.current!;
    p.style.transition = glide && !calm() ? "transform 0.28s ease-out" : "none";
    p.style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${z})`;
    p.style.setProperty("--z", String(1 / z));
    setZoom(Math.round(z * 4) / 4);
  };
  const around = (x: number, y: number, by: number, glide = false) => { const v = view.current, z = Math.min(MOST, Math.max(1, v.zoom * by)), k = z / v.zoom; go({ zoom: z, x: x - (x - v.x) * k, y: y - (y - v.y) * k }, glide); };
  const fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), tapped = useRef(0);
  const at = (e: React.PointerEvent | React.WheelEvent | React.MouseEvent) => { const b = box.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const down = (e: React.PointerEvent) => { if ((e.target as Element).closest("button, a, .map-card")) return; if (!fingers.current.size) moved.current = 0; fingers.current.set(e.pointerId, at(e)); if (view.current.zoom > 1 || fingers.current.size > 1) box.current!.setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId), now = at(e);
    if (!was) return;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    moved.current += Math.hypot(now.x - was.x, now.y - was.y);
    if (other) {
      const before = Math.hypot(was.x - other.x, was.y - other.y), after = Math.hypot(now.x - other.x, now.y - other.y);
      around((now.x + other.x) / 2, (now.y + other.y) / 2, after / Math.max(1, before));
    } else if (view.current.zoom > 1) go({ ...view.current, x: view.current.x + now.x - was.x, y: view.current.y + now.y - was.y });
    fingers.current.set(e.pointerId, now);
  };
  const up = (e: React.PointerEvent) => {
    const was = fingers.current.delete(e.pointerId);
    if (!was || e.type !== "pointerup" || fingers.current.size || moved.current > 8) return;
    const p = at(e), now = Date.now(), v = view.current, w = box.current!.clientWidth;
    if (now - tapped.current < 300) { tapped.current = 0; setPicked(null); return around(p.x, p.y, v.zoom > 2.9 ? 0 : 2, true); }
    tapped.current = now;
    if (!onToggle) return;
    const far = (s: Spot) => Math.hypot(s.x * w * v.zoom + v.x - p.x, s.y * w * SHAPE * v.zoom + v.y - p.y) - (painted.includes(s.slug) ? 5 : 0);
    const nearest = spots.reduce((a, b) => (far(b) < far(a) ? b : a));
    setPicked(far(nearest) < NEAR ? nearest : null);
  };
  useEffect(() => { // A trackpad pinch, or the wheel with Ctrl. The plain wheel belongs to the page.
    const el = box.current!, wheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); const b = el.getBoundingClientRect(); around(e.clientX - b.left, e.clientY - b.top, Math.exp(-e.deltaY * 0.012)); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const labels = useMemo(() => (width ? namesThatFit(places, width, zoom) : []), [places, width, zoom]);
  const place = (s: Spot) => ({ left: `${s.x * 100}%`, top: `${s.y * 100}%` }), known = !!picked && painted.includes(picked.slug);
  const middle = () => [box.current!.clientWidth / 2, box.current!.clientHeight / 2] as const;
  return (
    <div ref={box} className="north-map" data-zoomed={zoom > 1 || undefined} style={{ aspectRatio: 1 / SHAPE }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div ref={table} className="absolute inset-0">
        <div ref={paper} className="absolute inset-0 origin-top-left">
          <canvas ref={canvas} role="img" aria-label={label} className="absolute inset-0 size-full" />
          {onToggle && spots.map((s) => <i key={s.slug} className="north-dot" data-on={painted.includes(s.slug) || undefined} style={place(s)} />)}
          {!onToggle && places.map((s) => <i key={s.slug} className="north-dot" data-on style={place(s)} />)}
          {labels.map(({ spot, side }) => <b key={spot.slug} className="north-name" data-side={side} aria-hidden style={place(spot)}><span>{spot.short}</span></b>)}
          {picked && <i className="north-ring" style={place(picked)} />}
          {landing && <span key={landing.n} className="north-landing" style={place(landing.spot)}><Stamp spot={landing.spot} className="north-thump" /></span>}
        </div>
      </div>
      {failed && <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-xl bg-white/90 p-3 text-center font-semibold">The map could not be loaded. Your places below still work.</p>}
      {children}
      {onToggle && (
        <div className="absolute bottom-2 right-2 flex flex-col gap-1.5" hidden={!!picked}>
          <button type="button" aria-label="Closer" disabled={zoom >= MOST} className="north-zoom" onClick={() => around(...middle(), 1.8, true)}>+</button>
          <button type="button" aria-label="Further away" disabled={zoom <= 1} className="north-zoom" onClick={() => around(...middle(), 1 / 1.8, true)}>−</button>
        </div>
      )}
      {picked && onToggle && (
        <div className="map-card" role="group" aria-label={picked.name}>
          <Stamp spot={picked} small pencil={!known} className="size-14 shrink-0" />
          <p className="min-w-0 flex-1 leading-tight"><Link href={`/places/${picked.slug}`} className="block truncate font-bold underline decoration-glow decoration-2 underline-offset-3">{picked.name}</Link><span className="block truncate text-[0.88rem] text-muted">{picked.kind}{picked.height ? `, ${picked.height.toLocaleString("en")} m` : ""}</span></p>
          <button type="button" className={`${known ? "quiet-button" : "solid-button"} min-h-11 shrink-0 px-3.5 text-[0.95rem]`} onClick={() => { onToggle(picked.slug); setPicked(null); }}>{known ? "Undo" : picked.seen ? "I’ve seen it" : "I’ve been here"}</button>
          <button type="button" aria-label="Close" className="-mr-1 grid size-9 shrink-0 place-items-center rounded-lg text-xl hover:bg-ice" onClick={() => setPicked(null)}>×</button>
        </div>
      )}
    </div>
  );
}
