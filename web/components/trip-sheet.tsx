import type { CSSProperties } from "react";
import { TAPES, type Shown } from "@/lib/cards/trip-card";
import { isLatin, widthOf } from "@/lib/lettering";
import { spotOf } from "@/lib/passport";
import { BODY, byLine, factOf, FRAME, layOut, trail } from "@/lib/trip-page";
import { Paper } from "./passport-parts";
import { Stamp } from "./stamp";

const wides = (words: string) => words.match(/[mwMW]/g)?.length ?? 0; // They are wider still in heavy letters.
const GHOSTS = ["attabad-lake", "passu", "khunjerab-pass"]; // Where photos will go, before there are any.

/**
 * A trip on a page of the passport, with the same places as on the picture to share (lib/cards/trip-card.ts). `pick` makes every
 * photo a button; without any photos yet, the empty frames ask for them.
 */
export function TripSheet({ page, pick, add }: { page: Shown; pick?: (index: number) => void; add?: () => void }) {
  const empty = !page.items.length, lays = layOut(empty ? 3 : page.items.length), latin = isLatin(page.title), fact = factOf(page), one = page.items.length === 1 ? spotOf(page.items[0]!.place) : null;
  return (
    <div className="memo-stand">
      <Paper className="memo-sheet">
        <div className="memo-head">
          <h1 className={latin ? "memo-title" : "urdu memo-title-urdu"} dir="auto" style={{ "--all": Math.max(6, widthOf(page.title) * 1.12 + wides(page.title) * 0.16).toFixed(2) } as CSSProperties}>{page.title}</h1>
          <p className="memo-by"><span>{byLine(page)}</span><span aria-hidden lang="ur" dir="rtl" className="urdu">سفرنامہ</span></p>
        </div>
        <div className="memo-body" style={{ "--high": BODY } as CSSProperties}>
          <svg aria-hidden viewBox={`0 0 1080 ${BODY}`}><path d={trail(lays.length)} fill="none" stroke="#7d0c13" strokeOpacity=".5" strokeWidth="7" strokeLinecap="round" strokeDasharray="4 22" /></svg>
          {lays.map((l, i) => {
            const item = page.items[i], spot = spotOf(item?.place ?? GHOSTS[i]!)!, style = { "--x": l.x, "--y": l.y, "--w": l.w, "--tilt": `${l.tilt}deg`, "--i": i } as CSSProperties, words = item?.caption ?? "";
            const inside = (
              <>
                <i className="memo-tape" style={{ background: TAPES[i]![0], left: `${TAPES[i]![1] * 100 - 13}%` }} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="memo-photo" style={{ height: `${(FRAME.photo / FRAME.high) * 100}%` }}>{item ? <img src={item.src} alt={pick ? "" : `${words ? `${words}: ` : ""}${spot.name}`} /> : <b aria-hidden>+</b>}</span>
                {words && <span className={`memo-words ${isLatin(words) ? "" : "urdu"}`} dir="auto" style={{ "--all": (widthOf(words) * 1.06 + wides(words) * 0.16).toFixed(2), "--part": lays.length > 1 ? 1 : 0.62 } as CSSProperties}>{words}</span>}
              </>
            );
            return item ? pick ? <button key={`${i}${item.place}`} type="button" className="memo-frame" style={style} aria-label={`Change photo ${i + 1}: ${words || spot.name}`} onClick={() => pick(i)}>{inside}</button> : <a key={i} href={`#photo-${i + 1}`} className="memo-frame" style={style}>{inside}</a>
              : <button key={i} type="button" className="memo-frame" data-free style={style} aria-label={`Add photo ${i + 1}`} onClick={add}>{inside}</button>;
          })}
          {lays.map((l, i) => { const spot = spotOf(page.items[i]?.place ?? GHOSTS[i]!)!; return <span key={`${i}${spot.slug}`} className="memo-stamp" style={{ "--x": l.sx - l.ss / 2, "--y": l.sy - l.ss / 2, "--w": l.ss, "--i": i } as CSSProperties}><Stamp spot={spot} when={empty ? null : page.when} pencil={empty} className={empty ? "w-full" : "memo-press w-full"} /></span>; })}
          {one && <p className="memo-one"><span className="figure">{one.height ? `${one.height.toLocaleString("en")} m` : one.short}</span><span>{one.height ? one.name : one.line}</span></p>}
        </div>
        <p className="memo-fact">{fact || "\u00a0"}</p>
      </Paper>
    </div>
  );
}
