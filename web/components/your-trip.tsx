"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MONTHS } from "@/lib/season";
import { find, spans, type Wish, type Wishes } from "@/lib/wishes";

const DAYS = [3, 5, 7, 10]; // The planner makes trips of up to 10 days.
type Choice = { days: number; month: number; wish: string; which: number };

/** One sentence to fill in. The picture and the place answer at once from the guide's own seasons; no question is spent.
 *  It arrives over the last photo of the climb; its own picture opens once it is there, and leaves into the painted frame of the next part. */
export function YourTrip({ wishes, winter, arrived, onAim }: { wishes: Wishes; winter: { picture: string; focus: number }; arrived: boolean; onAim: (question: string) => void }) {
  const names = Object.keys(wishes), box = useRef<HTMLElement>(null), layer = useRef<HTMLDivElement>(null), words = useRef<HTMLDivElement>(null), timer = useRef(0);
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

  useEffect(() => { // Where the picture is: over the whole screen, then shrinking into [data-frame]. Both ends are measured, so it lands exactly.
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const place = () => {
      frame = 0;
      const section = box.current!.getBoundingClientRect(), slot = document.querySelector("[data-frame]")!.getBoundingClientRect();
      if (section.top > innerHeight * 1.2 || slot.bottom < -200) return;
      const gone = Math.min(1, Math.max(0, (-section.top / section.height - 0.1) / 0.66)), p = calm.matches ? Math.round(gone) : gone * gone * (3 - 2 * gone);
      const from = [0, -Math.max(0, section.top), section.width, section.height], to = [slot.left - section.left, slot.top - section.top, slot.width, slot.height];
      const [x, y, w, h] = from.map((a, i) => a + (to[i]! - a) * p), el = layer.current!;
      el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.width = `${w}px`; el.style.height = `${h}px`;
      el.style.setProperty("--shade", String(1 - Math.min(1, p * 1.6)));
      el.style.setProperty("--frame", String(Math.min(1, Math.max(0, (p - 0.08) / 0.3))));
      el.toggleAttribute("data-landed", p > 0.98);
      words.current!.style.opacity = String(1 - Math.min(1, gone * 3.5));
    };
    const later = () => { frame ||= requestAnimationFrame(place); };
    place();
    const sizes = new ResizeObserver(later); // The answer's words change the height of the section.
    sizes.observe(box.current!); sizes.observe(document.querySelector("[data-frame]")!);
    addEventListener("scroll", later, { passive: true });
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); removeEventListener("scroll", later); };
  }, []);
  // Each new picture opens as a circle from the word that was changed, over the one before it.
  useEffect(() => { setShots((all) => (all.at(-1)?.picture === shown.picture ? all : [...all.slice(-1), { id: (all.at(-1)?.id ?? 0) + 1, picture: shown.picture, focus: shown.focus, ...from.current }])); }, [shown.picture, shown.focus]);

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
      <div ref={layer} className="trip-layer" data-on={arrived || undefined}>
      {shots.map((s, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={s.id} src={s.picture} alt="" loading="lazy" className={`absolute inset-0 size-full object-cover ${i && s.id > 1 ? "trip-shot" : ""}`} style={{ objectPosition: `50% ${s.focus}%`, "--x": `${s.x}px`, "--y": `${s.y}px` } as React.CSSProperties} />
      ))}
        <div className="trip-shade" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/truck/frame.svg" alt="" loading="lazy" className="absolute inset-0 size-full opacity-(--frame)" />
        {place && <p className="truck-caption trip-caption"><span><Link href={`/places/${place.slug}`} className="font-bold underline underline-offset-2">{place.name}</Link> {place.credit?.text}</span></p>}
      </div>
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
