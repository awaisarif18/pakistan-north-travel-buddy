import type { CSSProperties, ReactNode } from "react";
import { picture } from "@/lib/north-map";

// The type of the passport. Wide, heavy figures for what counts; narrow capitals for what a thing is, in English and in Urdu as
// in a real passport; code lines at the foot; and painted letters only where something is being celebrated.

/** A heading in both languages. The Urdu is the same words, so a screen reader hears them once. */
export function Head({ id, children, urdu, level: Level = "h2", className = "" }: { id?: string; children: ReactNode; urdu: string; level?: "h1" | "h2"; className?: string }) {
  return (
    <div className={`flex items-end justify-between gap-4 ${className}`}>
      <Level id={id} className={`display ${Level === "h1" ? "text-[clamp(2.3rem,9vw,4.4rem)]" : "text-[clamp(1.65rem,5.6vw,2.3rem)]"}`}>{children}</Level>
      <span aria-hidden lang="ur" dir="rtl" className={`urdu shrink-0 leading-[1.5] opacity-85 ${Level === "h1" ? "text-[clamp(1.5rem,6vw,2.9rem)]" : "text-[clamp(1.15rem,4.4vw,1.6rem)]"}`}>{urdu}</span>
    </div>
  );
}

/** What something is called, in small narrow capitals, with its Urdu name beside it. */
export const Label = ({ children, urdu, className = "" }: { children: ReactNode; urdu?: string; className?: string }) => <span className={`label flex items-baseline justify-between gap-2 ${className}`}><span>{children}</span>{urdu && <span aria-hidden lang="ur" dir="rtl" className="urdu text-[1.15em] normal-case leading-none tracking-normal">{urdu}</span>}</span>;

/** The two lines at the foot of a passport page. They repeat what the page already says. */
export const CodeLines = ({ lines, className = "" }: { lines: [string, string]; className?: string }) => <p aria-hidden className={`code ${className}`}>{lines[0]}{"\n"}{lines[1]}</p>;

/** Passport paper: waves from edge to edge, and a rosette where asked. */
export function Paper({ children, rosette = false, className = "", style }: { children?: ReactNode; rosette?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <div className={`print-paper ${className}`} style={{ ...style, "--waves": `url(${picture("waves")})` } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {rosette && <img src={picture("rosette")} alt="" aria-hidden className="print-rosette" />}
      {children}
    </div>
  );
}

/** The gold on the cover: mountains under a sun of petals. */
export const Crest = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 200 200" className={className} aria-hidden>
    <defs><linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbe7ad" /><stop offset=".35" stopColor="#d9aa45" /><stop offset=".55" stopColor="#fff3c9" /><stop offset=".8" stopColor="#c08f2c" /><stop offset="1" stopColor="#f0d183" /></linearGradient></defs>
    <g fill="none" stroke="url(#foil)" strokeWidth="2.600" strokeLinejoin="round" strokeLinecap="round">
      {Array.from({ length: 24 }, (_, i) => <path key={i} transform={`rotate(${i * 15} 100 100)`} d="M100,10C106,18 106,27 100,35C94,27 94,18 100,10Z" fill={i % 2 ? "url(#foil)" : "none"} />)}
      <circle cx="100" cy="100" r="61" /><circle cx="100" cy="100" r="55" strokeWidth="1.200" strokeDasharray="1 5" />
      <path d="M52,124L84,74L98,92L118,62L148,124" /><path d="M84,74L77,90L85,87L91,95L98,92M118,62L108,82L117,78L124,88L131,84" strokeWidth="1.800" />
      <path d="M50,132H150M60,140H140M74,148H126" strokeWidth="2" />
    </g>
  </svg>
);
