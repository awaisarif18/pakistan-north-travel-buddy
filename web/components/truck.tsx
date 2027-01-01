"use client";
import art from "@/content/truck.json";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import { HORN_MS, soundHorn } from "@/lib/horn";
import { forBoard, isLatin, widthOf } from "@/lib/lettering";
import { calledBy, whoIsHere } from "@/lib/viewer";
import { placesOf } from "@/lib/passport";
import { usePassport } from "@/lib/passport-store";
import { Stamp } from "./north-map";
import { Fringe } from "./truck-back";

export type Painting = { slug: string; name: string; short: string; ask: string; src: string; small: string; alt: string };
const SWEEP = 5200; // How long the headlights look around before they rest on the painting.
const START = 2600, TURN = 6000; // The engine runs this long after the start; and how long each painting stays when they change by themselves.

/** The painted truck at dusk above Hunza. The pointer is your headlights, a round window puts its place in the painting, and the horn works.
 *  components/journey.tsx drives it away. `still` is when it may change its own painting: standing there, with nobody typing. */
export function Truck({ paintings, urdu, now, still, onPaint }: { paintings: Painting[]; urdu: string; now: number; still: boolean; onPaint: (to: number) => void }) {
  const scene = useRef<HTMLElement>(null), jolt = useRef<(force: number, ms: number) => void>(() => {});
  const [shown, setShown] = useState<{ now: number; was: number | null }>({ now, was: null }), [chosen, setChosen] = useState(false), [name, setName] = useState(""), [honk, setHonk] = useState(0);
  const { passport } = usePassport(), stickers = placesOf(Object.keys(passport.visits)).slice(-4).reverse(); // The newest places of whoever has a passport, stuck on the glass.
  if (shown.now !== now) setShown({ now, was: shown.now }); // The old painting stays underneath while the new one dries.

  useEffect(() => { whoIsHere().then((v) => setName(v.name ? calledBy(v.name) : ""), () => {}); }, []);

  useEffect(() => {
    const box = scene.current!, page = box.closest(".journey")!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const fine = matchMedia("(pointer: fine)").matches, lights = box.querySelectorAll<HTMLElement>(".truck-night, .truck-beam"), fringe = box.querySelector<HTMLElement>(".truck-fringe")!;
    let x = box.clientWidth / 2, y = box.clientHeight * 1.15, swing = 0, speed = 0, frame = 0, began = 0, off: ReturnType<typeof setTimeout>;
    let aim: { x: number; y: number } | null = null;
    const step = (time: number) => {
      if (page.hasAttribute("data-driving")) { frame = 0; return; }
      began ||= time;
      const age = time - began, w = box.clientWidth, h = box.clientHeight;
      const to = aim ?? (age < SWEEP ? { x: w * (0.5 + 0.26 * Math.sin(age / 830)), y: h * (0.5 - 0.1 * Math.sin(age / 640)) } : { x: w / 2, y: h * 0.52 });
      const dx = fine ? (to.x - x) * 0.075 : 0, dy = fine ? (to.y - y) * 0.075 : 0;
      x += dx; y += dy;
      speed = (speed - swing * 0.05 - dx * 0.035) * 0.945;
      swing = Math.max(-11, Math.min(11, swing + speed));
      if (fine) for (const light of lights) { light.style.setProperty("--x", `${x.toFixed(1)}px`); light.style.setProperty("--y", `${y.toFixed(1)}px`); }
      fringe.style.transform = `skewX(${swing.toFixed(2)}deg)`;
      const rest = (!fine || age > SWEEP) && Math.abs(dx) + Math.abs(dy) < 0.05 && Math.abs(speed) + Math.abs(swing) < 0.05;
      frame = rest ? 0 : requestAnimationFrame(step);
    };
    const wake = () => { frame ||= requestAnimationFrame(step); };
    jolt.current = (force, ms) => {
      if (page.hasAttribute("data-driving")) return;
      speed += force;
      box.toggleAttribute("data-running", true);
      clearTimeout(off);
      off = setTimeout(() => box.removeAttribute("data-running"), ms);
      wake();
    };
    const move = (e: PointerEvent) => { const at = box.getBoundingClientRect(); aim = { x: e.clientX - at.left, y: e.clientY - at.top }; wake(); };
    const leave = () => { aim = null; wake(); };
    if (fine) { box.addEventListener("pointermove", move); box.addEventListener("pointerdown", move); box.addEventListener("pointerleave", leave); window.addEventListener("resize", leave); }
    jolt.current(2, START); // The engine starts.
    return () => { cancelAnimationFrame(frame); clearTimeout(off); jolt.current = () => {}; box.removeEventListener("pointermove", move); box.removeEventListener("pointerdown", move); box.removeEventListener("pointerleave", leave); window.removeEventListener("resize", leave); };
  }, []);

  // Until someone chooses, the painting changes by itself, which shows what the round windows are for. Never for someone who asked for less movement or less data.
  useEffect(() => {
    const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (chosen || !still || saving || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = (now + 1) % paintings.length, box = scene.current!, page = box.closest(".journey")!;
    let gone = false, timer: ReturnType<typeof setTimeout>;
    const turn = async () => {
      const busy = document.hidden || page.hasAttribute("data-driving") || page.contains(document.activeElement) || box.querySelector(".truck-hands :hover");
      if (!busy) {
        const picture = new Image();
        picture.src = paintings[next]!.src;
        await picture.decode().catch(() => {}); // Ready before the brush touches the board.
        if (!gone) onPaint(next);
      } else timer = setTimeout(turn, 1500);
    };
    timer = setTimeout(turn, TURN);
    return () => { gone = true; clearTimeout(timer); };
  }, [chosen, still, now, paintings, onPaint]);

  const press = () => { if (!soundHorn()) return; setHonk((n) => n + 1); jolt.current(3, HORN_MS); };
  const painting = paintings[now]!, was = shown.was;
  const title = name ? ["Welcome back,", forBoard(name)] : ["Follow me", "north"];
  return (
    <section ref={scene} className="truck-scene" aria-label="A painted truck on the Karakoram Highway at dusk">
      {/* eslint-disable @next/next/no-img-element */}
      <div className="truck-street">
        <img src={art.dusk} alt="" fetchPriority="high" className="truck-road" />
        <img src={art["stall-dusk"]} alt="" className="roadside-stall" /><img src={art["stone-dusk"]} alt="" className="roadside-stone" />
      </div>
      <div className="truck-dust" aria-hidden>{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>
      <div className="truck-drive"><div className="truck">
        <div className="truck-part truck-painting bg-night">
          {was !== null && <img src={paintings[was]!.src} alt="" className="absolute inset-0 size-full object-cover" />}
          <img key={painting.slug} src={painting.src} alt={painting.alt} fetchPriority={was === null ? "high" : undefined} className={`absolute inset-0 size-full object-cover ${was === null ? "" : "truck-painted"}`} />
        </div>
        {stickers.length > 0 && <div className="truck-part truck-painting truck-stickers" aria-hidden>{stickers.map((s) => <span key={s.slug} className="truck-painted"><Stamp spot={s} small /></span>)}</div>}
        {paintings.map((p, i) => <img key={p.slug} src={p.small} alt="" className={`truck-part truck-window-${i} object-cover`} />)}
        <picture><source srcSet={art.tall} media="(max-aspect-ratio: 1/1)" /><img src={art.wide} alt="" fetchPriority="high" className="absolute inset-0 size-full" /></picture>
        <Fringe />
        {[0, 1].map((i) => <b key={i} className={`truck-part truck-lamp-${i} truck-tail`} aria-hidden><i key={honk} className={honk ? "truck-flash" : ""} /></b>)}
        <p className={`truck-part truck-crown ${urdu}`} lang="ur" dir="rtl" title="Look, but with love">دیکھ مگر پیار سے</p>
        <div className="truck-part truck-board">
          <h1 key={name} className={name ? "truck-painted" : ""} style={{ "--all": widthOf(title.join(" ")).toFixed(2), "--row": Math.max(...title.map(widthOf)).toFixed(2) } as CSSProperties}>
            {title.map((words, i) => <Fragment key={i}>{i > 0 && " "}<span className={`lettered ${isLatin(words) ? "" : "lettered-urdu"}`} data-c={words}>{words}</span></Fragment>)}
          </h1>
          <p>Ask about roads, seasons, treks<span className="truck-more"> and stays in Pakistan’s mountains</span>, or get a trip planned<span className="truck-more"> day by day</span>.</p>
        </div>
        {paintings.map((p, i) => <span key={p.slug} className={`truck-part truck-name-${i} truck-name`} aria-hidden>{p.short}</span>)}
        <p className="truck-part truck-plate" aria-hidden>K2 · 8611</p>
      </div></div>
      <div className="truck-night" /><div className="truck-beam" />
      <div className="truck-grip"><div className="truck truck-hands">
        {paintings.map((p, i) => <button key={p.slug} type="button" aria-label={`Paint ${p.name} on the truck`} aria-pressed={i === now} title={p.name} onClick={() => { setChosen(true); if (i !== now) onPaint(i); }} className={`truck-part truck-pick truck-pick-${i}`} />)}
        {paintings.map((p, i) => <span key={p.slug} className={`truck-part truck-window-${i} truck-ring`} data-on={i === now || undefined} aria-hidden />)}
        <button type="button" onClick={press} aria-label="Sound the truck’s horn" title="Sound the horn" className="truck-part truck-horn"><img key={honk} src={art.horn} alt="" className={honk ? "truck-honk" : ""} /></button>
        <p className="truck-part truck-painting truck-caption" aria-live={chosen ? "polite" : "off"}>
          <span><Link href={`/places/${painting.slug}`} className="font-bold underline underline-offset-2">{painting.name}</Link></span>
        </p>
      </div></div>
      {/* eslint-enable @next/next/no-img-element */}
    </section>
  );
}
