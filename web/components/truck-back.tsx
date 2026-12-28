"use client";
import art from "@/content/truck.json";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { forBoard, isLatin, rowsOf, widthOf } from "@/lib/lettering";

const RUN = 2600; // How long the engine shakes the truck after something happens. It is never left running beside a form.
const FINISHED = 1300; // A pause this long after a letter means the name is done.

/** The beads under the bumper, in eight pieces so that they can swing. */
export const Fringe = () => <div className="truck-part truck-fringe" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</div>;

/**
 * The painted back of a truck, with a name on its boards. It answers: the beads swing with the pointer and with every letter, a
 * sheen slides over the tin, and when the name is finished the tail lights blink. Only transforms and opacity change.
 */
export function TruckBack({ urdu, name = "", plate = "K2 · 8611", lazy = false, children }: { urdu: string; name?: string; plate?: string; lazy?: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), push = useRef<(force: number, sweep?: boolean) => void>(() => {}), [running, setRunning] = useState(false), [blink, setBlink] = useState(0);

  useEffect(() => {
    const truck = root.current!, fringe = truck.querySelector<HTMLElement>(".truck-fringe")!, sheens = truck.querySelectorAll<HTMLElement>("[data-sheen]");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let swing = 0, speed = 0, sheen = -0.3, aim = -0.3, frame = 0, off: ReturnType<typeof setTimeout>, last = 0;
    const step = () => {
      speed = (speed - swing * 0.045) * 0.945;
      swing += speed;
      sheen += (aim - sheen) * 0.07;
      fringe.style.transform = `skewX(${swing.toFixed(2)}deg)`;
      const x = (sheen * truck.clientWidth).toFixed(1);
      for (const one of sheens) one.style.transform = `translateX(${x}px)`;
      frame = Math.abs(speed) + Math.abs(swing) < 0.04 && Math.abs(aim - sheen) < 0.002 ? 0 : requestAnimationFrame(step);
    };
    const wake = () => { frame ||= requestAnimationFrame(step); };
    push.current = (force, sweep) => {
      speed += force;
      if (sweep) aim = aim > 0.5 ? -0.3 : 1.3;
      setRunning(true);
      clearTimeout(off);
      off = setTimeout(() => setRunning(false), RUN);
      wake();
    };
    const move = (e: PointerEvent) => {
      const at = truck.getBoundingClientRect();
      if (!at.width) return;
      aim = Math.min(1.3, Math.max(-0.3, (e.clientX - at.left) / at.width));
      speed += Math.max(-0.5, Math.min(0.5, (e.clientX - (last || e.clientX)) * 0.012));
      last = e.clientX;
      wake();
    };
    if (matchMedia("(pointer: fine)").matches) window.addEventListener("pointermove", move, { passive: true });
    push.current(1.6, true);
    return () => { cancelAnimationFrame(frame); clearTimeout(off); window.removeEventListener("pointermove", move); push.current = () => {}; };
  }, []);

  const letters = useRef(0);
  useEffect(() => {
    if (!name) { letters.current = 0; return; }
    push.current(++letters.current % 2 ? 0.9 : -0.9);
    const done = setTimeout(() => { setBlink((n) => n + 1); push.current(1.4, true); }, FINISHED);
    return () => clearTimeout(done);
  }, [name]);

  const loading = lazy ? "lazy" : undefined;
  return (
    <div ref={root} className="truck truck-back" data-running={running || undefined} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art.back} alt="" loading={loading} className="absolute inset-0 size-full" />
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className={`truck-part truck-tin truck-tin-${i}`}><i data-sheen /></div>)}
      <Fringe />
      {blink > 0 && [0, 1].map((i) => <b key={`${i}-${blink}`} className={`truck-part truck-lamp truck-lamp-${i}`} />)}
      <p className={`truck-part truck-crown ${urdu}`} lang="ur" dir="rtl">دیکھ مگر پیار سے</p>
      <div className="truck-part truck-board">{children}</div>
      <p className="truck-part truck-plate">{plate}</p>
    </div>
  );
}

/** Words lettered as truck painters do: thick, lit from above, with a deep red edge. New letters are brushed on; `slowly` paints them one after the other. A name gets its capitals; `plain` words stay as they are. */
export function Painted({ words, plain = false, outline = false, slowly = false, brush = false }: { words: string; plain?: boolean; outline?: boolean; slowly?: boolean; brush?: boolean }) {
  const shown = plain ? words : forBoard(words), latin = isLatin(shown), rows = rowsOf(shown);
  let at = 0;
  return (
    <span className={`painted-words ${outline ? "painted-outline" : ""} ${latin ? "" : "painted-urdu"}`} dir={latin ? undefined : "auto"} style={{ "--rows": rows.length, "--row": Math.max(...rows.map(widthOf)).toFixed(2), "--all": widthOf(shown).toFixed(2) } as CSSProperties}>
      {rows.map((row, r) => (
        <span key={r} className="painted-row">
          {(latin ? [...row] : [row]).map((letter, i) => <i key={`${i}${letter}`} data-c={letter} className="lettered" style={slowly ? { animationDelay: `${0.35 + 0.075 * at++}s` } : undefined}>{letter}</i>)}
          {brush && r === rows.length - 1 && <b className="painted-brush" />}
        </span>
      ))}
    </span>
  );
}

/** The name board by itself, where there is no room for a truck. */
export const NameBoard = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div aria-hidden className={`name-board ${className}`}><div>{children}</div></div>;

/** The painted highway above Hunza, with a tea stall and the milestone to Khunjerab. */
export function Roadside({ lazy = false }: { lazy?: boolean }) {
  const loading = lazy ? "lazy" : undefined;
  /* eslint-disable @next/next/no-img-element */
  return <><img src={art.scene} alt="" loading={loading} className="truck-road" /><img src={art.stall} alt="" loading={loading} className="roadside-stall" /><img src={art.stone} alt="" loading={loading} className="roadside-stone" /></>;
  /* eslint-enable @next/next/no-img-element */
}
