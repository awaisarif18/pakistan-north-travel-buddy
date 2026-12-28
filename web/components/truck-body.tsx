import type { CSSProperties, ReactNode } from "react";
import type { Painting } from "./truck";

const CHAINS = 25;
export const pictureOf = (p: Painting) => ({ src: `${p.file}.webp`, width: p.photo.width, height: p.photo.height, style: { objectPosition: `50% ${p.photo.focus}%` } });

/** The drawn truck from behind, with holes where the photos show. The landing page, the sign-up pages and the drive after joining put their own painting and words on it.
 *  `tall` keeps the tall drawing whatever the shape of the screen; its place comes from .truck-tall (app/truck.css). */
export function TruckBody({ paintings, urdu, tall = false, lazy = false, picture, children }: { paintings: Painting[]; urdu: string; tall?: boolean; lazy?: boolean; picture: ReactNode; children: ReactNode }) {
  const loading = lazy ? "lazy" : undefined;
  return (
    <div className="truck">
      {/* eslint-disable @next/next/no-img-element */}
      <div className="truck-part truck-chains" aria-hidden>{Array.from({ length: CHAINS }, (_, i) => <i key={i} />)}</div>
      <div className="truck-part truck-painting bg-night">{picture}</div>
      {paintings.map((p, i) => <img key={p.slug} src={`${p.file}-small.webp`} alt="" loading={loading} className={`truck-part truck-window-${i} object-cover`} />)}
      {tall
        ? <img src="/truck/tall.svg" alt="" loading={loading} className="absolute inset-0 size-full" />
        : <picture><source srcSet="/truck/tall.svg" media="(max-aspect-ratio: 1/1)" /><img src="/truck/wide.svg" alt="" className="absolute inset-0 size-full" /></picture>}
      <p className={`truck-part truck-crown ${urdu}`} lang="ur" dir="rtl" title="Look, but with love">دیکھ مگر پیار سے</p>
      <div className="truck-part truck-board">{children}</div>
      <p className="truck-part truck-plate" aria-hidden>K2 · 8611</p>
      {/* eslint-enable @next/next/no-img-element */}
    </div>
  );
}

const ROOM = 22; // Letters that can still be read on the board; a longer name goes by its first word.
export const forBoard = (words: string) => {
  const whole = words.trim().replace(/\s+/g, " "), short = [...whole].length > ROOM ? whole.split(" ")[0]! : whole;
  return [...short].slice(0, ROOM).join("");
};

/** Words painted in the truck's yellow and red, as large as they fit. New letters are brushed on; `slowly` paints them one after the other. */
export function Painted({ words, outline = false, slowly = false, brush = false }: { words: string; outline?: boolean; slowly?: boolean; brush?: boolean }) {
  const shown = forBoard(words), size = (part: string) => [...part].length;
  // The letters of joined scripts, such as Urdu, must stay together to keep their shape.
  const apart = /^[\p{Script=Latin}\p{M}\p{N}\p{P}\s]*$/u.test(shown);
  let at = 0;
  const lines = shown.split(" "), rows = lines.length > 2 ? [lines[0]!, lines.slice(1).join(" ")] : lines;
  return (
    <span className={`painted-words ${outline ? "painted-outline" : ""}`} style={{ "--all": Math.max(4, size(shown)), "--row": Math.max(4, ...rows.map(size)) } as CSSProperties}>
      {rows.map((row, r) => (
        <span key={r} className="painted-row">
          {apart ? [...row].map((letter, i) => <i key={`${i}${letter}`} style={slowly ? { animationDelay: `${0.35 + 0.075 * at++}s` } : undefined}>{letter}</i>) : <i>{row}</i>}
          {brush && r === rows.length - 1 && <b className="painted-brush" />}
        </span>
      ))}
    </span>
  );
}

/** The name board by itself, where there is no room for a truck. */
export const NameBoard = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div aria-hidden className={`name-board ${className}`}><div>{children}</div></div>;
