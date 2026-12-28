"use client";
import art from "@/content/truck.json";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MONTHS } from "@/lib/season";
import { find, spans, type Wish, type Wishes } from "@/lib/wishes";

const DAYS = [3, 5, 7, 10]; // The planner makes trips of up to 10 days.
/** Told how far the trip has scrolled away, in screens. */
export type Leave = (gone: number) => void;
type Choice = { days: number; month: number; wish: string; which: number };

/** One sentence to fill in. The picture and the place answer at once from the guide's own seasons; no question is spent.
 *  It arrives over the last photo of the climb; its own picture opens once it is there, and leaves into the painted frame of the next part. */
export function YourTrip({ wishes, winter, arrived, near, onAim, pin, leave }: { wishes: Wishes; winter: { picture: string; focus: number }; arrived: boolean; near: boolean; onAim: (question: string) => void; pin: HTMLElement | null; leave: React.RefObject<Leave> }) {
  const names = Object.keys(wishes), box = useRef<HTMLElement>(null), layer = useRef<HTMLDivElement>(null), photo = useRef<HTMLDivElement>(null), shade = useRef<HTMLDivElement>(null), frame = useRef<HTMLImageElement>(null), ratio = useRef(1.5), words = useRef<HTMLDivElement>(null), timer = useRef(0);
  const [choice, setChoice] = useState<Choice>({ days: 5, month: 4, wish: names[0]!, which: 0 });
  const [shots, setShots] = useState<{ id: number; picture: string; focus: number; x: number; y: number }[]>([]);
  const found = find(wishes, choice.wish, choice.month, choice.days);
  const place = found.kind === "yes" ? found.places[choice.which % found.places.length]! : found.kind === "days" ? found.place : null;
  const shown = place ?? winter, from = useRef({ x: 0, y: 0 });

  useEffect(() => { // Start on the next month with a real choice of places: in winter, people are planning for spring.
    const now = new Date().getMonth(), next = Array.from({ length: 12 }, (_, i) => (now + i) % 12);
    setChoice((c) => ({ ...c, month: next.find((m) => names.filter((w) => find(wishes, w, m, 5).kind === "yes").length > 3) ?? c.month }));
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishes]);
  const question = found.kind === "yes" ? `What should I know before going to ${place!.name}?` : `What is open in ${MONTHS[choice.month]}?`;
  useEffect(() => onAim(question), [question, onAim]);

  useEffect(() => { // The picture shrinks from the whole screen into [data-frame]. It is only scaled, never resized, so a phone need not draw it again.
    const el = layer.current, slot = document.querySelector<HTMLElement>("[data-frame]");
    if (!pin || !el || !slot) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let w = 1, h = 1, left = 0, top = 0, sw = 1, sh = 1, last = -1;
    const measure = () => {
      const road = pin.parentElement!.getBoundingClientRect(), to = slot.getBoundingClientRect();
      w = pin.offsetWidth; h = pin.offsetHeight; left = to.left - road.left; top = to.top - (road.bottom - h); sw = to.width; sh = to.height; last = -1;
    };
    const mix = (a: number, b: number, p: number) => a + (b - a) * p;
    leave.current = (gone) => {
      const t = Math.min(1, Math.max(0, (gone - 0.06) / 0.72)), p = calm.matches ? Math.round(t) : t * t * (3 - 2 * t);
      if (p === last) return;
      last = p;
      const sx = mix(1, sw / w, p), sy = mix(1, sh / h, p), wide = Math.max(w, h * ratio.current), k = mix(1, Math.max(sw / wide, (sh * ratio.current) / wide), p);
      el.style.transform = `translate3d(${mix(0, left, p).toFixed(1)}px, ${mix(0, top, p).toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      photo.current!.style.transform = `scale(${(k / sx).toFixed(4)}, ${(k / sy).toFixed(4)})`; // Undoes the squeeze, so the photo keeps its shape.
      shade.current!.style.opacity = String(1 - Math.min(1, p * 1.6));
      frame.current!.style.opacity = String(Math.min(1, Math.max(0, (p - 0.08) / 0.3)));
      words.current!.style.opacity = String(1 - Math.min(1, t * 3.2));
      el.toggleAttribute("data-moving", p > 0 && p < 1);
      slot.toggleAttribute("data-landed", p === 1);
    };
    measure();
    const sizes = new ResizeObserver(() => { measure(); dispatchEvent(new Event("scroll")); });
    sizes.observe(pin); sizes.observe(pin.parentElement!); sizes.observe(slot);
    return () => { sizes.disconnect(); leave.current = () => {}; };
  }, [pin, leave]);
  // Each new picture opens as a circle from the word that was changed, over the one before it.
  useEffect(() => { if (near) setShots((all) => (all.at(-1)?.picture === shown.picture ? all : [...all.slice(-1), { id: (all.at(-1)?.id ?? 0) + 1, picture: shown.picture, focus: shown.focus, ...from.current }])); }, [shown.picture, shown.focus, near]);

  const change = (el: Element | null, next: Partial<Choice>) => {
    if (el && box.current) { const a = el.getBoundingClientRect(), b = box.current.getBoundingClientRect(); from.current = { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top }; }
    setChoice((c) => ({ ...c, which: 0, ...next }));
  };
  const surprise = (el: Element) => {
    clearTimeout(timer.current);
    const any = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
    const good = names.flatMap((wish) => DAYS.flatMap((days) => MONTHS.flatMap((_, month) => (find(wishes, wish, month, days).kind === "yes" ? [{ wish, days, month }] : []))));
    let spins = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 10;
    const spin = () => { const pick = any(good); change(el, { ...pick, which: Math.floor(Math.random() * 3) }); if (--spins > 0) timer.current = window.setTimeout(spin, 60 + (10 - spins) * 16); };
    spin();
  };
  const plan = (p: Wish, days = choice.days) => `/trips?${new URLSearchParams({ destination: p.to, days: String(days), month: MONTHS[choice.month]! })}`;
  const word = "display cursor-pointer appearance-none border-b-[0.055em] border-glow bg-transparent leading-[1.05] text-[#ffb488] [field-sizing:content] max-w-full hover:text-white [&>option]:bg-white [&>option]:text-lg [&>option]:font-medium [&>option]:tracking-normal [&>option]:text-ink";

  return (
    <section ref={box} id="your-trip" className="relative scroll-mt-[-5rem] text-white">
      {pin && createPortal(
        <div ref={layer} className="trip-layer" data-on={arrived || undefined} aria-hidden>
          <div ref={photo} className="absolute inset-0" style={{ transformOrigin: `50% ${shown.focus}%` }}>
            {shots.map((s, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={s.id} src={s.picture} alt="" className={`trip-photo ${i && s.id > 1 ? "trip-shot" : ""}`} onLoad={(e) => { ratio.current = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight; e.currentTarget.style.setProperty("--ratio", String(ratio.current)); }} style={{ "--focus": s.focus / 100, "--x": `${s.x}px`, "--y": `${s.y}px` } as React.CSSProperties} />
            ))}
          </div>
          <div ref={shade} className="trip-shade" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={frame} src={art.frame} alt="" className="absolute inset-0 size-full opacity-0" />
        </div>, pin)}
      {pin && place && createPortal(<p className="truck-caption trip-caption"><span><Link href={`/places/${place.slug}`} className="font-bold underline underline-offset-2">{place.name}</Link> {place.credit?.text}</span></p>, document.querySelector("[data-frame]")!)}
      <div ref={words} className="relative flex min-h-lvh flex-col justify-between gap-10 px-5 pb-[calc(100lvh-100svh+6.6rem)] pt-[clamp(3rem,10svh,6rem)] sm:px-[6vw]">
      <h2 className="display max-w-[13em] text-[clamp(2.3rem,min(7.2vw,12.5svh),7rem)] leading-[1.09]">
        I have <select className={word} aria-label="How long" value={choice.days} onChange={(e) => change(e.target, { days: Number(e.target.value) })}>{DAYS.map((d) => <option key={d} value={d}>{d} days</option>)}</select>{" "}
        in <select className={word} aria-label="Month" value={choice.month} onChange={(e) => change(e.target, { month: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>{" "}
        and I want to see <select className={word} aria-label="What you want to see" value={choice.wish} onChange={(e) => change(e.target, { wish: e.target.value })}>{names.map((w) => <option key={w}>{w}</option>)}</select>
      </h2>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div aria-live="polite" className="max-w-[38rem]">
          {found.kind === "yes" && place && <>
            <h3 className="display text-[clamp(1.6rem,3.2vw,2.9rem)]"><Link href={`/places/${place.slug}`} className="decoration-glow decoration-4 underline-offset-[0.2em] hover:underline">{place.name}</Link></h3>
            <p className="mt-2 text-lg font-medium leading-snug">{place.words}</p>
            {found.places.length > 1 && <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2">{found.places.map((p, i) => p !== place && <button key={p.name} type="button" className="link" onClick={(e) => change(e.currentTarget, { which: i })}>or {p.name}</button>)}</p>}
          </>}
          {found.kind === "days" && <>
            <h3 className="display text-[clamp(1.6rem,3.2vw,2.9rem)]">Not in {choice.days} days</h3>
            <p className="mt-2 text-lg font-medium leading-snug">{found.place.name} is the quickest one, and with the drive from Islamabad it needs about {found.place.days} days.</p>
          </>}
          {found.kind === "month" && <>
            <h3 className="display text-[clamp(1.6rem,3.2vw,2.9rem)]">Not in {MONTHS[choice.month]}</h3>
            <p className="mt-2 text-lg font-medium leading-snug">Our guide gives {spans(found.months)} for this. {found.instead.length ? `In ${MONTHS[choice.month]} you could see:` : "Most high roads and treks are under snow then, so ask about the lower valleys."}</p>
            {found.instead.length > 0 && <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2">{found.instead.map((o) => <button key={o.place.slug} type="button" className="link" onClick={(e) => change(e.currentTarget, { wish: o.wish, days: Math.max(choice.days, o.place.days) })}>{o.place.name}</button>)}</p>}
          </>}
          {place?.credit && <p className="mt-4 text-[0.85rem] text-white/85"><a href={place.credit.href} target="_blank" rel="noopener" className="hover:underline">{place.credit.text}</a></p>}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" onClick={(e) => surprise(e.currentTarget)} className="solid-button min-h-14 bg-white px-6 text-lg hover:bg-glow-soft">Surprise me</button>
          {found.kind === "yes" && place && <Link href={plan(place)} className="solid-button min-h-14 px-6 text-lg">Plan {choice.days} days there</Link>}
          {found.kind === "days" && <button type="button" onClick={(e) => change(e.currentTarget, { days: found.place.days })} className="solid-button min-h-14 px-6 text-lg">Make it {found.place.days} days</button>}
          {found.kind === "month" && <Link href="/ask" className="solid-button min-h-14 px-6 text-lg">Ask about {MONTHS[choice.month]}</Link>}
        </div>
      </div>
      </div>
    </section>
  );
}
