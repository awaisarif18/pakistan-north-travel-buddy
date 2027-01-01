"use client";
import { useEffect, useRef, useState } from "react";
import { artOf } from "@/lib/cards/truck-card";
import { spotOf, type Passport } from "@/lib/passport";
import { openPhoto } from "@/lib/photo-keep";
import { CAPTION_ROOM, PHOTO } from "@/lib/trip-page";
import { cutPhoto, MovePhoto, type View } from "./face-photo";
import { Stamp } from "./stamp";
import { PlacePick } from "./trip-fields";
import { Notice } from "./ui";

/** One photo of a trip page while it is being made. `kept` is a photo that is already saved, `new` one from this phone, `art` our painting. */
export type Item = { key: number; id?: string; place: string; caption: string; kind: "kept" | "new" | "art"; src: string; full?: HTMLCanvasElement; view?: View };
export const MIDDLE: View = { x: 0.5, y: 0.45, zoom: 1 };
/** The part of a photo that is on the page, small enough to send. */
export const cutFor = (full: HTMLCanvasElement, view: View) => cutPhoto(full, view, PHOTO.w, PHOTO.h).toDataURL("image/jpeg", 0.88);

/** One photo up close: what is in the frame, where it was, and a few words for under it. */
export function PhotoBox({ item, number, of, visits, done, move, remove, close }: { item: Item; number: number; of: number; visits: Passport["visits"]; done: (item: Item) => void; move: (by: -1 | 1) => void; remove: () => void; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), picker = useRef<HTMLInputElement>(null), [it, setIt] = useState(item), [problem, setProblem] = useState(""), spot = spotOf(it.place)!;
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  const set = (next: Partial<Item>) => setIt((was) => ({ ...was, ...next }));
  const choose = async (file?: File) => { if (!file) return; setProblem(""); try { set({ kind: "new", full: await openPhoto(file), view: MIDDLE }); } catch { setProblem("That picture can’t be opened here. Try a JPG or a screenshot of it."); } };
  const paint = () => set({ kind: "art", full: undefined, view: undefined });
  const finish = () => { const caption = it.caption.trim(); done(it.kind === "new" && it.full ? { ...it, caption, src: cutFor(it.full, it.view!) } : { ...it, caption, src: it.kind === "art" ? artOf(it.place) : it.src }); };
  const moved = (by: -1 | 1) => { finish(); move(by); };
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="photo-title" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <form className="space-y-4 p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); finish(); }}>
        <div className="flex items-center justify-between gap-3"><h2 id="photo-title" className="display text-[1.5rem]">Photo {number}{of > 1 && <span className="text-muted"> of {of}</span>}</h2>
          {of > 1 && <div className="flex gap-1.5"><button type="button" aria-label="Earlier on the page" disabled={number === 1} className="grid size-10 place-items-center rounded-lg bg-ice text-lg font-bold hover:bg-line disabled:opacity-40" onClick={() => moved(-1)}>↑</button><button type="button" aria-label="Later on the page" disabled={number === of} className="grid size-10 place-items-center rounded-lg bg-ice text-lg font-bold hover:bg-line disabled:opacity-40" onClick={() => moved(1)}>↓</button></div>}
        </div>
        <div className="relative">
          {it.kind === "new" && it.full ? <MovePhoto photo={it.full} view={it.view!} change={(view) => set({ view })} wide={500} high={400} className="w-full rounded-lg" />
            /* eslint-disable-next-line @next/next/no-img-element */
            : <img src={it.kind === "art" ? artOf(it.place) : it.src} alt="" className="aspect-[5/4] w-full rounded-lg bg-ice object-cover" />}
          <span className="pointer-events-none absolute right-2 top-2 grid size-[4.6rem] place-items-center rounded-full bg-[#fbf3df]/95 shadow-lift"><Stamp key={it.place} spot={spot} small className="stamp-down size-16" /></span>
        </div>
        {problem && <Notice tone="error">{problem}</Notice>}
        <div className="flex flex-wrap gap-2"><button type="button" className="quiet-button flex-1 justify-center whitespace-nowrap" onClick={() => picker.current?.click()}>{it.kind === "art" ? "Use my photo" : "Another photo"}</button>{it.kind !== "art" && <button type="button" className="quiet-button flex-1 justify-center whitespace-nowrap" onClick={paint}>Our painting</button>}</div>
        <input ref={picker} type="file" accept="image/*" className="hidden" aria-label="Your photo" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
        <PlacePick label="Where is it?" value={it.place} pick={(place) => set({ place })} visits={visits} />
        <label className="block"><span className="label mb-1.5 flex justify-between text-[0.86rem]"><span>A few words under it</span><span className="tabular-nums text-muted" aria-hidden>{CAPTION_ROOM - it.caption.length}</span></span><input className="field" value={it.caption} maxLength={CAPTION_ROOM} placeholder="Bas 5 minute aur" onChange={(e) => set({ caption: e.target.value })} /></label>
        <button type="submit" className="solid-button w-full text-lg">Done</button>
        <p className="flex justify-between"><button type="button" className="rounded-lg py-1 font-semibold text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => { remove(); }}>Take it off the page</button><button type="button" className="rounded-lg py-1 font-semibold text-muted hover:text-ink" onClick={() => box.current?.close()}>Close</button></p>
      </form>
    </dialog>
  );
}
