"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PhotoInfo } from "@/lib/photos";

/** `file` is where the picture is, without "-small" and the ending. A photo of our own has no page or licence to link to. */
export type Painting = { slug: string; name: string; ask: string; file: string; photo: Pick<PhotoInfo, "width" | "height" | "alt" | "focus" | "artist"> & Partial<Pick<PhotoInfo, "page" | "licence">> };
const CHAINS = 25, SWEEP = 5200; // How long the headlights look around before they rest on the painting.

/** The back of a painted truck, at night on the Karakoram Highway. The pointer is your headlights; a round window puts its place in the painting.
 *  components/journey.tsx drives it away. */
export function Truck({ paintings, urdu, now, onPaint }: { paintings: Painting[]; urdu: string; now: number; onPaint: (to: number) => void }) {
  const scene = useRef<HTMLElement>(null), [was, setWas] = useState<number | null>(null);

  useEffect(() => {
    const box = scene.current!;
    // No pointer to follow, or no wish for movement: the light stays on the painting.
    if (matchMedia("(prefers-reduced-motion: reduce), (pointer: coarse)").matches) return;
    const page = box.closest(".journey")!, lights = box.querySelectorAll<HTMLElement>(".truck-night, .truck-beam"), chains = box.querySelector<HTMLElement>(".truck-chains")!;
    let x = box.clientWidth / 2, y = box.clientHeight * 1.15, swing = 0, speed = 0, frame = 0, began = 0;
    let aim: { x: number; y: number } | null = null;
    const step = (time: number) => {
      if (page.hasAttribute("data-driving")) { frame = 0; return; }
      began ||= time;
      const age = time - began, w = box.clientWidth, h = box.clientHeight;
      const to = aim ?? (age < SWEEP ? { x: w * (0.5 + 0.26 * Math.sin(age / 830)), y: h * (0.5 - 0.1 * Math.sin(age / 640)) } : { x: w / 2, y: h * 0.52 });
      const dx = (to.x - x) * 0.075, dy = (to.y - y) * 0.075;
      x += dx; y += dy;
      speed = (speed - swing * 0.05 - dx * 0.09) * 0.94;
      swing = Math.max(-26, Math.min(26, swing + speed));
      for (const light of lights) { light.style.setProperty("--x", `${x.toFixed(1)}px`); light.style.setProperty("--y", `${y.toFixed(1)}px`); }
      chains.style.setProperty("--swing", `${swing.toFixed(2)}deg`);
      const still = age > SWEEP && Math.abs(dx) + Math.abs(dy) < 0.05 && Math.abs(speed) + Math.abs(swing) < 0.05;
      frame = still ? 0 : requestAnimationFrame(step);
    };
    const wake = () => { frame ||= requestAnimationFrame(step); };
    const move = (e: PointerEvent) => { const at = box.getBoundingClientRect(); aim = { x: e.clientX - at.left, y: e.clientY - at.top }; wake(); };
    const leave = () => { aim = null; wake(); };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerdown", move);
    box.addEventListener("pointerleave", leave);
    window.addEventListener("resize", leave);
    wake();
    return () => { cancelAnimationFrame(frame); box.removeEventListener("pointermove", move); box.removeEventListener("pointerdown", move); box.removeEventListener("pointerleave", leave); window.removeEventListener("resize", leave); };
  }, []);

  const painting = paintings[now]!;
  const src = (p: Painting) => ({ src: `${p.file}.webp`, width: p.photo.width, height: p.photo.height, style: { objectPosition: `50% ${p.photo.focus}%` } });
  return (
    <section ref={scene} className="truck-scene" aria-label="A painted truck on the Karakoram Highway">
      {/* eslint-disable @next/next/no-img-element */}
      <img src="/photos/sost.webp" alt="" className="truck-road" />
      <div className="truck-drive"><div className="truck">
        <div className="truck-part truck-chains" aria-hidden>{Array.from({ length: CHAINS }, (_, i) => <i key={i} />)}</div>
        <div className="truck-part truck-painting bg-night">
          {was !== null && <img {...src(paintings[was]!)} alt="" className="absolute inset-0 size-full object-cover" />}
          <img key={painting.slug} {...src(painting)} alt={painting.photo.alt} fetchPriority="high" className={`absolute inset-0 size-full object-cover ${was === null ? "" : "truck-painted"}`} />
        </div>
        {paintings.map((p, i) => <img key={p.slug} src={`${p.file}-small.webp`} alt="" className={`truck-part truck-window-${i} object-cover`} />)}
        <picture><source srcSet="/truck/tall.svg" media="(max-aspect-ratio: 1/1)" /><img src="/truck/wide.svg" alt="" className="absolute inset-0 size-full" /></picture>
        <p className={`truck-part truck-crown ${urdu}`} lang="ur" dir="rtl" title="Look, but with love">دیکھ مگر پیار سے</p>
        <div className="truck-part truck-board">
          <h1>Follow me <span>north</span></h1>
          <p>Ask about roads, seasons, treks and stays in Pakistan’s mountains, or get a trip planned day by day.</p>
        </div>
        <p className="truck-part truck-plate" aria-hidden>K2 · 8611</p>
      </div></div>
      <div className="truck-night" /><div className="truck-beam" />
      <div className="truck truck-hands">
        {paintings.map((p, i) => <button key={p.slug} type="button" aria-label={`Paint ${p.name} on the truck`} aria-pressed={i === now} title={p.name} onClick={() => { if (i === now) return; setWas(now); onPaint(i); }} className={`truck-part truck-window-${i} rounded-full hover:ring-4 hover:ring-white aria-pressed:ring-4 aria-pressed:ring-glow`} />)}
        <p className="truck-part truck-painting truck-caption" aria-live="polite">
          <span><Link href={`/places/${painting.slug}`} className="font-bold underline underline-offset-2">{painting.name}</Link> {painting.photo.page ? <a href={painting.photo.page} target="_blank" rel="noopener" className="hover:underline">Photo: {painting.photo.artist}<span className="max-sm:sr-only">, {painting.photo.licence}</span></a> : `Photo: ${painting.photo.artist}`}</span>
        </p>
      </div>
      {/* eslint-enable @next/next/no-img-element */}
    </section>
  );
}
