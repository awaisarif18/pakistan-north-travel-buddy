import { useId, type CSSProperties } from "react";
import { stampOf } from "@/lib/north-map";
import type { Spot } from "@/lib/passport";
import { footOf, inkOf } from "@/lib/stamps";

/** A rubber stamp in its own ink, or still in pencil. `when` is written on a large one, and some months change its ink. */
export function Stamp({ spot, when, pencil = false, small = false, className = "", style }: { spot: Spot; when?: string | null; pencil?: boolean; small?: boolean; className?: string; style?: CSSProperties }) {
  const id = useId(), foot = small ? "" : footOf(spot, when), type = { fontWeight: 700, letterSpacing: 1.2, textAnchor: "middle", fill: "currentColor" } as const;
  return (
    <span aria-hidden className={`stamp ${pencil ? "stamp-pencil" : ""} ${className}`} style={{ "--stamp": `url(${stampOf(spot.slug, small)})`, "--ink": inkOf(spot, pencil ? null : when), rotate: `${spot.tilt}deg`, ...style } as CSSProperties}>
      <i />
      {foot && (
        <svg viewBox="0 0 300 300">
          {spot.shape === "round" || spot.shape === "scallop"
            ? <><path id={id} d="M25,150A125,125 0 0 0 275,150" fill="none" /><text {...type} fontSize="20"><textPath href={`#${id}`} startOffset="50%">{foot}</textPath></text></>
            : <text {...type} fontSize="21" x="150" y={spot.shape === "arch" ? 267 : 243}>{foot}</text>}
        </svg>
      )}
    </span>
  );
}
