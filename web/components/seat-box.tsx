"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Crew } from "@/lib/crew";
import { count, signUpLink } from "@/lib/invite";
import { dropPhoto, keepPhoto, openPhoto, takePhoto } from "@/lib/photo-keep";
import { cutPhoto, MovePhoto } from "./face-photo";
import { People } from "./people";
import { SignIn } from "./sign-in";
import { Notice } from "./ui";

const KEPT = "north-seat", DAY = 864e5;
export type Wish = { crew: string; seat: number | null; called: string; person: number; photo: boolean };
/** A seat that a guest has chosen waits in their browser while they join. */
export function keptSeat(crew: string): Wish | null { try { const w = JSON.parse(localStorage.getItem(KEPT) ?? "null"); return w?.crew === crew && Date.now() - w.at < DAY ? w : null; } catch { return null; } }
const keepSeat = (wish: Wish) => { try { localStorage.setItem(KEPT, JSON.stringify({ ...wish, at: Date.now() })); } catch { /* They choose again. */ } };
export const dropSeat = () => { try { localStorage.removeItem(KEPT); } catch { /* Nothing was kept. */ } dropPhoto("seat"); };

/** Sits someone down. Gives the truck as it then is, or why it could not be. */
export async function sitDown(wish: Wish, face: HTMLCanvasElement | null, keepFace = false): Promise<Crew | string> {
  const response = await fetch(`/api/crews/${wish.crew}/seat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seat: wish.seat, called: wish.called, person: wish.person, face: face ? face.toDataURL("image/jpeg", 0.9).split(",")[1] : null, keep_face: keepFace }) }).catch(() => null);
  const answer = await response?.json().catch(() => null);
  return response?.ok ? (answer as Crew) : answer?.error?.message ?? "That didn’t work. Check your connection and try again.";
}

/** Who sits in a window: a painted traveler or one's own photo, and a name. A guest chooses first and joins after. */
export function SeatBox({ crew, seat, called: first, person: start, member, canSignIn, done, close }: { crew: Crew; seat: number | null; called: string; person: number; member: boolean; canSignIn: boolean; done: (crew: Crew) => void; close: () => void }) {
  const mine = crew.seats.find((s) => s.seat === crew.mine), box = useRef<HTMLDialogElement>(null), picker = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<"painted" | "photo">(mine?.face ? "photo" : "painted"), [person, setPerson] = useState(mine?.person ?? start), [called, setCalled] = useState(mine?.name ?? first), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [view, setView] = useState({ x: 0.5, y: 0.35, zoom: 1 }), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [joining, setJoining] = useState(false);
  const wish: Wish = { crew: crew.id, seat, called: called.trim(), person, photo: kind === "photo" && !!photo }, keeps = kind === "photo" && !photo && !!mine?.face;
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  useEffect(() => { if (joining) count("crew", "shown"); }, [joining]);
  const choose = async (file?: File) => { if (!file) return; setProblem(""); try { setPhoto(await openPhoto(file)); setView({ x: 0.5, y: 0.35, zoom: 1 }); setKind("photo"); } catch { setProblem("That picture can’t be opened here. Try a JPG or a screenshot of it."); } };
  const sit = async () => {
    const face = wish.photo ? cutPhoto(photo!, view) : null;
    if (!member) { keepSeat(wish); if (face) keepPhoto(face, "seat"); setJoining(true); return; }
    setBusy(true); setProblem("");
    const answer = await sitDown(wish, face, keeps);
    setBusy(false);
    if (typeof answer === "string") setProblem(answer); else { done(answer); box.current?.close(); }
  };
  const next = `/safarnama/crew/${crew.id}?sit=1`, click = () => count("crew", "clicked");
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="seat-title" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <div className="space-y-5 p-5 sm:p-6">
        <div><p className="label text-[0.84rem] text-ember">{crew.name}</p><h2 id="seat-title" className="display mt-1 text-[1.6rem]">{joining ? "Your seat is waiting" : mine ? "Change your window" : "Who’s in this window?"}</h2></div>
        {joining ? (
          <div className="space-y-3">
            <p>Join free to take it. You come straight back here, and nothing you chose is lost.</p>
            <div onClickCapture={click} className="space-y-2.5"><SignIn next={next} from="crew" wide /><Link href={signUpLink(next, "crew", true)} className="quiet-button w-full justify-center">Use email instead</Link></div>
            <button type="button" className="rounded-lg py-1 font-semibold text-muted hover:text-ink" onClick={() => { dropSeat(); setJoining(false); }}>Back</button>
          </div>
        ) : (
          <>
            <fieldset><legend className="sr-only">Your face</legend>
              <div className="grid grid-cols-2 gap-2">{([["painted", "Painted me"], ["photo", "My photo"]] as const).map(([v, label]) => <label key={v} className="chip"><input type="radio" name="face" className="sr-only" checked={kind === v} onChange={() => { setKind(v); if (v === "photo" && !photo && !mine?.face) picker.current?.click(); }} />{label}</label>)}</div>
              <input ref={picker} type="file" accept="image/*" className="hidden" aria-label="Your photo" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
            </fieldset>
            {kind === "painted" ? <People person={person} pick={setPerson} />
              : photo ? <MovePhoto photo={photo} view={view} change={setView} />
              /* eslint-disable-next-line @next/next/no-img-element */
              : keeps ? <div className="grid justify-items-center"><img src={`/api/crews/${crew.id}/faces/${crew.mine}?v=${mine!.face}`} alt="Your photo now" className="w-44 rounded-full border-[6px] border-[#ffd21f]" /></div>
              : <button type="button" className="mx-auto grid size-44 place-items-center rounded-full border-[5px] border-dashed border-[#b9a77c] bg-[#fbf3df] text-center font-bold" onClick={() => picker.current?.click()}>Choose<br />a photo</button>}
            {kind === "photo" && <p className="text-[0.95rem] leading-snug text-muted">{(photo || keeps) && <><button type="button" className="link text-ink" onClick={() => picker.current?.click()}>Use another</button>. </>}We keep it small, without hidden details such as where it was taken. Only people with this link can see it, and you can take it off any time.</p>}
            <label className="block"><span className="label mb-1.5 block text-[0.84rem]">Name under the window</span><input className="field" value={called} maxLength={40} autoComplete="given-name" placeholder="Your name" onChange={(e) => setCalled(e.target.value)} /></label>
            {problem && <Notice tone="error">{problem}</Notice>}
            {!member && !canSignIn ? <Notice>Accounts aren’t switched on here, so seats can’t be taken.</Notice> : <button type="button" className="solid-button w-full text-lg" disabled={busy || !called.trim() || (kind === "photo" && !photo && !keeps)} onClick={() => void sit()}>{busy ? "Sitting down…" : mine ? "Save" : "Take this seat"}</button>}
            <button type="button" className="rounded-lg py-1 font-semibold text-muted hover:text-ink" onClick={() => box.current?.close()}>Close</button>
          </>
        )}
      </div>
    </dialog>
  );
}
/** The photo that waited while its owner joined. */
export const keptFace = () => takePhoto("seat", true);
