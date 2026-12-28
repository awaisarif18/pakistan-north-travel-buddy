"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { airAt, boilsAt } from "@/lib/height";
import type { PhotoInfo } from "@/lib/photos";
import type { Wishes } from "@/lib/wishes";
import { AskBox } from "./ask-box";
import { Truck, type Painting } from "./truck";
import { YourTrip } from "./your-trip";

export type Camp = { name: string; m: number; words: string; ask: string; href: string | null; photo: PhotoInfo };
const n = (value: number) => Math.round(value).toLocaleString("en");
const between = (from: number, to: number, value: number) => Math.min(1, Math.max(0, (value - from) / (to - from)));
const TOP = 9000; // The top of the ruler, in metres.
const DRIVE = 110, LEG = 72; // How far the truck driving off, and one leg of the climb, scroll: hundredths of the screen.

/**
 * The landing page as one journey behind one pinned screen: the truck drives away down its road, becomes the marker on the
 * height ruler, climbs until the road ends, and K2 stays in place while the trip sentence arrives over it. Scrolling is the
 * only thing that moves it. One question box starts on the truck's bumper and stays at the foot of the screen.
 */
export function Journey({ paintings, urdu, camps, wishes, winter, children }: { paintings: Painting[]; urdu: string; camps: Camp[]; wishes: Wishes; winter: { picture: string; focus: number }; children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null), road = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), floors = useRef<(HTMLDivElement | null)[]>([]);
  const words = useRef<HTMLDivElement>(null), lead = useRef<HTMLDivElement>(null), dusk = useRef<HTMLDivElement>(null), ruler = useRef<HTMLElement>(null), marker = useRef<HTMLSpanElement>(null), truck = useRef<HTMLElement | null>(null);
  const metres = useRef<HTMLSpanElement>(null), air = useRef<HTMLElement>(null), tea = useRef<HTMLElement>(null);
  const [here, setHere] = useState(-1), [onFoot, setOnFoot] = useState(false), [arrived, setArrived] = useState(false);
  const [part, setPart] = useState<"truck" | "climb" | "trip" | "answer">("truck"), [painted, setPainted] = useState(0), [aim, setAim] = useState("");
  const last = camps.length - 1, roadEnds = camps.find((c) => c.name.startsWith("Khunjerab"))!.m;

  useEffect(() => {
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const show = (el: HTMLElement | null, amount: number) => { if (el) { el.style.opacity = amount.toFixed(3); el.style.visibility = amount > 0 ? "visible" : "hidden"; } };
    let frame = 0;
    const place = () => {
      frame = 0;
      const w = stage.current!.clientWidth, h = stage.current!.clientHeight, y = -road.current!.getBoundingClientRect().top;
      const step = (value: number) => (calm.matches ? Math.round(value) : value);
      const go = step(between(0, (DRIVE * h) / 100, y)), along = between((DRIVE * h) / 100, ((DRIVE + LEG * last) * h) / 100, y) * last, over = (y - ((DRIVE + LEG * last) * h) / 100) / h;

      // The truck keeps one speed, so its size follows 1 / distance, towards the point where the road in the photo ends.
      const css = root.current!.style;
      css.setProperty("--go", go.toFixed(4));
      css.setProperty("--bar", step(between(0.02, 0.4, go)).toFixed(4));
      const far = 1 / (1 + 13 * between(0, 0.66, go) ** 1.5);
      css.setProperty("--far", far.toFixed(4));
      css.setProperty("--night", (1 - between(0.48, 0.82, go)).toFixed(3));
      root.current!.toggleAttribute("data-driving", go > 0.1);
      root.current!.toggleAttribute("data-far", go >= 0.66); // From here on it is the small truck of the ruler, at the same spot and size.
      root.current!.toggleAttribute("data-day", go >= 0.82);

      // Each stop holds still for a moment, then the climb to the next one speeds up and slows down.
      const i = Math.min(last - 1, Math.floor(along)), t = between(0.15, 0.85, along - i), rise = calm.matches ? Math.round(t) : t * t * (3 - 2 * t);
      const height = i + rise, m = camps[i]!.m + (camps[i + 1]!.m - camps[i]!.m) * rise;
      floors.current.forEach((floor, k) => {
        if (!floor) return;
        const near = go > 0.3 && Math.abs(height - k) < 1.5;
        floor.style.visibility = near ? "visible" : "hidden";
        floor.style.transform = `translate3d(0, ${((height - k) * h).toFixed(1)}px, 0)`; // Always: a waiting photo above the screen is not fetched yet.
      });
      metres.current!.textContent = n(m);
      air.current!.textContent = `${Math.round(airAt(m) * 100)}%`;
      tea.current!.textContent = `${Math.round(boilsAt(m))}°C`;

      const leaving = 1 - between(0.02, 0.3, over);
      show(words.current, between(0.72, 0.96, go) * leaving);
      show(ruler.current, go < 0.66 ? 0 : leaving);
      ruler.current!.style.setProperty("--marks", between(0.72, 0.96, go).toFixed(3));
      show(lead.current, between(0.72, 0.96, go) * (1 - between(0.12, 0.3, along)));
      show(dusk.current, between(0, 0.6, over));

      // The far-away truck glides from the end of the road to its place on the ruler.
      const box = ruler.current!, fly = 1 - step(between(0.68, 1, go)) ** 1.4, size = (truck.current ??= root.current!.querySelector<HTMLElement>(".truck")!).offsetWidth * far / marker.current!.offsetWidth, bottom = (m / TOP) * box.clientHeight;
      marker.current!.style.bottom = `${bottom.toFixed(1)}px`;
      marker.current!.style.transform = `translate(${((w / 2 - (box.offsetLeft + box.offsetWidth)) * fly).toFixed(1)}px, ${((h * 0.54 - (box.offsetTop + box.clientHeight - bottom)) * fly).toFixed(1)}px) translate(50%, 50%) scale(${(1 + fly * (size - 1)).toFixed(3)})`;

      setHere(go < 0.05 ? -1 : rise > 0.5 ? i + 1 : i);
      setOnFoot(m > roadEnds + 5);
      setArrived((was) => over > (was ? 0.45 : 0.6)); // Not the same line both ways, so it cannot flicker.
      const trip = road.current!.getBoundingClientRect().bottom / h;
      setPart(go < 0.6 ? "truck" : over < 0.5 ? "climb" : trip > 0.6 ? "trip" : "answer");
      stage.current!.style.opacity = trip < 0.9 ? "0" : "1"; // The trip's own picture covers it by then, and shrinks away from it.
    };
    const later = () => { frame ||= requestAnimationFrame(place); };
    place();
    addEventListener("scroll", later, { passive: true });
    addEventListener("resize", later);
    return () => { cancelAnimationFrame(frame); removeEventListener("scroll", later); removeEventListener("resize", later); };
  }, [camps, last, roadEnds]);

  const climbTo = useCallback((to: number) => {
    const h = stage.current!.clientHeight;
    scrollTo({ top: scrollY + road.current!.getBoundingClientRect().top + ((DRIVE + LEG * to) * h) / 100 + 1, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);
  const camp = camps[Math.max(0, here)]!;
  const ask = part === "truck" ? paintings[painted]!.ask : part === "climb" ? camp.ask : part === "trip" ? aim : "Can I take a small car to Skardu?";
  return (
    <div ref={root} className="journey">
      <div className="journey-bar"><AskBox placeholder={ask} /></div>
      <div ref={road} className="relative z-[1]">
        <div ref={stage} data-sky className="sticky top-0 h-lvh overflow-hidden bg-night-deep text-white">
          {camps.map((c, i) => (
            <div key={c.name} ref={(el) => { floors.current[i] = el; }} className="invisible absolute inset-0 will-change-transform" style={{ transform: `translateY(${-100 * i}%)` }} aria-hidden>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/photos/${c.photo.file}.webp`} alt="" width={c.photo.width} height={c.photo.height} loading={here >= 0 && i <= here + 2 ? "eager" : "lazy"} decoding="async" className={`climb-photo ${i ? "climb-over" : ""}`} style={{ objectPosition: `50% ${c.photo.focus}%` }} />
              {i > 0 && <div className="climb-cloud" />}
            </div>
          ))}
          <div className="climb-shade" />
          <Truck paintings={paintings} urdu={urdu} now={painted} onPaint={setPainted} />

          <section aria-labelledby="climb">
            <div ref={lead} className="invisible absolute inset-x-0 top-0 bg-linear-to-b from-night-deep/75 via-night-deep/45 to-transparent px-5 pb-24 pt-[clamp(2rem,9svh,6rem)] opacity-0 sm:px-[6vw]">
              <h2 id="climb" className="display max-w-[13em] text-[clamp(2rem,4.4vw,3.6rem)]">From Islamabad to K2 in one scroll</h2>
              <p className="mt-4"><a href="#your-trip" className="rounded-lg bg-night-deep/70 px-3 py-2 font-semibold hover:bg-night-deep">Skip the climb</a></p>
            </div>

            <nav ref={ruler} aria-label="Stops on the climb" className="invisible absolute bottom-[calc(100lvh-100svh+7rem)] right-4 top-[12vh] w-40 opacity-0 max-sm:bottom-[54vh] max-sm:w-10 sm:right-[4vw]">
              {Array.from({ length: TOP / 250 + 1 }, (_, i) => <span key={i} className={`absolute right-0 h-0.5 bg-white/60 opacity-(--marks) ${i % 4 ? "w-3" : "w-6"}`} style={{ bottom: `${((i * 250) / TOP) * 100}%` }} aria-hidden />)}
              {camps.map((c, i) => <button key={c.name} type="button" onClick={() => climbTo(i)} aria-current={i === here ? "step" : undefined} className="climb-stop" style={{ bottom: `${(c.m / TOP) * 100}%` }}>{c.name}<span className="sr-only">, {n(c.m)} metres</span></button>)}
              <span ref={marker} className="climb-marker" aria-hidden>
                <span className={onFoot ? "opacity-0" : ""}><span className="climb-truck" /></span>
                <svg viewBox="0 0 24 34" className={onFoot ? "" : "opacity-0"} fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="13" cy="4" r="2.6" fill="#fff" stroke="none" /><path d="M8.500 9.500h-3v8h3.500" fill="#f39a64" stroke="#f39a64" /><path d="M12 9.500 11 19l4.500 5 .5 8M11 19l-3 6-4 6M12 10.500l4 5 4 1" /><path d="M21 11v21" strokeWidth="1.600" stroke="#f39a64" /></svg>
              </span>
            </nav>

            <div ref={words} className="invisible absolute bottom-[calc(100lvh-100svh+6.4rem)] left-5 w-[min(40rem,calc(100vw-2.5rem))] opacity-0 [text-shadow:0_1px_14px_rgb(12_26_51/0.6)] sm:left-[6vw]">
              <p className="display -ml-[0.04em] text-[clamp(4rem,min(15vw,32svh-6rem),13.5rem)] max-sm:text-[4.7rem] leading-[0.8] tabular-nums" aria-hidden><span ref={metres}>{n(camps[0]!.m)}</span><span className="ml-[0.15em] text-[0.22em]">m</span></p>
              <div aria-live="polite" className="mt-[clamp(1.6rem,4.4svh,2.6rem)] min-h-[7.2rem] sm:min-h-[6.6rem]">
                <h3 className="display text-[clamp(1.5rem,3vw,2.5rem)]">{camp.name}<span className="sr-only">, {n(camp.m)} metres</span></h3>
                <p className="mt-2 max-w-[32em] text-[1.06rem] font-medium leading-snug sm:text-xl">{camp.words}{camp.href && <> <Link href={camp.href} className="link whitespace-nowrap">Read more</Link></>}</p>
              </div>
              <p className="mt-3 flex flex-wrap gap-x-7 gap-y-1 font-semibold" aria-hidden><span><b ref={air} className="climb-number">{Math.round(airAt(camps[0]!.m) * 100)}%</b> of sea-level air</span><span>tea boils at <b ref={tea} className="climb-number">{Math.round(boilsAt(camps[0]!.m))}°C</b></span></p>
              <p className="mt-2 text-[0.85rem] text-white/85"><a href={camp.photo.page} target="_blank" rel="noopener" className="hover:underline">Photo: {camp.photo.artist}, {camp.photo.licence}</a></p>
            </div>
          </section>
          <div ref={dusk} className="pointer-events-none invisible absolute inset-0 bg-linear-to-b from-night-deep/65 via-night-deep/20 via-55% to-night-deep/85 opacity-0" />
        </div>
        <div style={{ height: `${DRIVE + LEG * last}lvh` }} />
        <YourTrip wishes={wishes} winter={winter} arrived={arrived} onAim={setAim} />
      </div>
      {children}
    </div>
  );
}
