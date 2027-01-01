"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { crewCard } from "@/lib/cards/crew-card";
import { invitation, SEATS, type Crew } from "@/lib/crew";
import { cardName } from "@/lib/kept";
import { openPhoto } from "@/lib/photo-keep";
import { calledBy } from "@/lib/viewer";
import { CrewTruck, Face } from "./crew-truck";
import { Head, Paper } from "./passport-parts";
import { dropSeat, keptFace, keptSeat, SeatBox, sitDown } from "./seat-box";
import { ShareSheet } from "./share-sheet";
import { TripFields, whenOf, type TripOf } from "./trip-fields";
import { Notice } from "./ui";

const LOOK = 20_000; // How often an open page looks whether someone has sat down.

/** Changing the trip, for whoever looks after the truck. */
function Edit({ crew, done, close }: { crew: Crew; done: (crew: Crew) => void; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [trip, setTrip] = useState<TripOf>({ name: crew.name, place: crew.place, year: crew.when?.slice(0, 4) ?? "", month: crew.when?.slice(5) ?? "", night: crew.night }), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  const save = async () => { setBusy(true); const r = await fetch(`/api/crews/${crew.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: trip.name.trim(), place: trip.place, when: whenOf(trip), night: trip.night }) }).catch(() => null); setBusy(false); if (!r?.ok) return setFailed(true); done(await r.json()); box.current?.close(); };
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="edit-title" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <form className="space-y-5 p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); void save(); }}><h2 id="edit-title" className="display text-[1.6rem]">Change the trip</h2><TripFields trip={trip} set={(next) => setTrip((was) => ({ ...was, ...next }))} />{failed && <Notice tone="error">That didn’t work. Please try again.</Notice>}<button type="submit" className="solid-button w-full text-lg" disabled={busy || !trip.name.trim()}>Save</button><button type="button" className="rounded-lg py-1 font-semibold text-muted hover:text-ink" onClick={() => box.current?.close()}>Close</button></form>
    </dialog>
  );
}

/** Asks once more before something goes. */
function Sure({ children, sure, act, className = "" }: { children: React.ReactNode; sure: string; act: () => void; className?: string }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (!asked) return; const timer = setTimeout(() => setAsked(false), 4500); return () => clearTimeout(timer); }, [asked]);
  return <button type="button" className={`rounded-lg py-1.5 font-semibold underline-offset-4 hover:underline ${asked ? "text-ember" : "text-[#5b5548]"} ${className}`} onClick={() => (asked ? act() : setAsked(true))}>{asked ? sure : children}</button>;
}

/** A crew's truck and its six seats, as everyone with the link sees them. */
export function CrewPage({ first, name, person, member, canSignIn, urdu, font }: { first: Crew; name: string | null; person: number; member: boolean; canSignIn: boolean; urdu: string; /** The same letters by their name, for the picture. */ font: string }) {
  const router = useRouter(), [crew, setCrew] = useState(first), [seat, setSeat] = useState<number | null | undefined>(undefined), [editing, setEditing] = useState(false), [sheet, setSheet] = useState(false), [note, setNote] = useState(""), [problem, setProblem] = useState(""), [gone, setGone] = useState(false), [typed, setTyped] = useState("");
  const [group, setGroup] = useState<HTMLCanvasElement | null>(null), [groupY, setGroupY] = useState(0.35), picker = useRef<HTMLInputElement>(null), settled = useRef(false);
  const aboard = crew.mine !== null, left = SEATS - crew.seats.length, address = typeof location === "undefined" ? "" : `${location.origin}/safarnama/crew/${crew.id}`;

  const look = useCallback(async () => { const r = await fetch(`/api/crews/${first.id}`).catch(() => null); if (r?.status === 404) setGone(true); else if (r?.ok) setCrew(await r.json()); }, [first.id]);
  useEffect(() => { // Friends sit down while the page is open.
    const again = () => { if (!document.hidden) void look(); }, timer = setInterval(again, LOOK);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [look]);
  useEffect(() => { // Back from joining: the seat that was chosen before is taken now.
    if (settled.current) return;
    settled.current = true;
    setTyped(cardName());
    const query = new URLSearchParams(location.search), wish = keptSeat(crew.id);
    if (location.search) history.replaceState(null, "", `/safarnama/crew/${crew.id}`);
    if (!member || !wish) return;
    void (async () => {
      const face = wish.photo ? await keptFace() : null, answer = crew.mine ? crew : await sitDown(wish, face);
      dropSeat();
      if (typeof answer === "string") { setProblem(answer); if (query.has("sit")) setSeat(null); } else { setCrew(answer); if (wish.photo && !face) setNote("You’re aboard. Your photo didn’t come along, so please choose it once more."); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const empty = async (n: number) => { setProblem(""); const r = await fetch(`/api/crews/${crew.id}/seats/${n}`, { method: "DELETE" }).catch(() => null); if (!r?.ok) return setProblem("That didn’t work. Please try again."); if (n === crew.mine && crew.seats.length === 1) router.push("/safarnama/crew"); else void look(); };
  const remove = async () => { const r = await fetch(`/api/crews/${crew.id}`, { method: "DELETE" }).catch(() => null); if (r?.ok) router.push("/safarnama/crew"); else setProblem("That didn’t work. Please try again."); };
  const send = async () => { try { if (!navigator.share) throw new Error("none"); await navigator.share({ title: crew.name, text: invitation(crew), url: address }); } catch (error) { if ((error as Error).name !== "AbortError") await copy(); } };
  const copy = () => navigator.clipboard.writeText(`${invitation(crew)} ${address}`).then(() => setNote("Copied, with a few words for your friends."), () => setNote(address));
  if (gone) return <div className="mx-auto max-w-xl px-5 py-24"><h1 className="display text-4xl">This truck has driven off</h1><p className="mt-3 text-muted">It was deleted, or everyone got off.</p><a href="/safarnama/crew" className="solid-button mt-6">Start your own</a></div>;
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-stretch">
      <div className="bg-night lg:relative"><div className="lg:sticky lg:top-0"><CrewTruck crew={crew} urdu={urdu} pick={aboard ? undefined : setSeat} /></div></div>
      <Paper>
        <div className="mx-auto max-w-[36rem] px-4 pb-16 pt-7 sm:px-8 sm:pt-10">
          <Head urdu="نشستیں">{crew.seats.length} of {SEATS} aboard</Head>
          {problem && <div className="mt-4"><Notice tone="error">{problem}</Notice></div>}
          {note && <p role="status" className="mt-4 break-words rounded-xl bg-white/80 px-4 py-3 font-semibold">{note}</p>}
          <div className="mt-5 grid gap-2.5">
            {!aboard && left > 0 && <button type="button" className="solid-button text-lg" onClick={() => setSeat(null)}>Take a seat</button>}
            {aboard && left > 0 && <button type="button" className="solid-button text-lg" onClick={send}>Send the link to friends</button>}
            {aboard && <div className="grid grid-cols-2 gap-2.5">{left > 0 && <button type="button" className="quiet-button justify-center" onClick={copy}>Copy link</button>}<button type="button" className={`${left ? "quiet-button justify-center" : "solid-button col-span-2 text-lg"}`} onClick={() => setSheet(true)}>Share our truck</button></div>}
            {!aboard && left === 0 && <p className="font-semibold">All six seats are taken. <a href="/safarnama/crew" className="link">Start your own truck</a></p>}
          </div>
          <ul className="mt-9 grid grid-cols-3 gap-x-3 gap-y-7">
            {Array.from({ length: SEATS }, (_, i) => i + 1).map((n) => {
              const s = crew.seats.find((x) => x.seat === n), own = n === crew.mine;
              return (
                <li key={n} className="crew-seat">
                  {s ? <><span className="crew-ring"><Face crew={crew.id} seat={s} /></span><span className="w-full"><span className="block truncate text-[1.12rem] font-extrabold leading-tight [font-stretch:110%]">{s.name}</span>{own ? <button type="button" className="link text-[0.95rem]" onClick={() => setSeat(n)}>Change</button> : crew.owner ? <Sure sure="Sure?" act={() => void empty(n)} className="!py-0 text-[0.95rem]">Remove<span className="sr-only"> {s.name}</span></Sure> : null}</span></>
                    : aboard ? <><span className="crew-ring" data-free><span aria-hidden>{n}</span></span><span className="font-semibold text-[#6d6553]">Free</span></>
                    : <><button type="button" className="crew-ring" data-free aria-label={`Sit in window ${n}`} onClick={() => setSeat(n)}><span aria-hidden>+</span></button><span className="font-semibold text-[#6d6553]">Sit here</span></>}
                </li>
              );
            })}
          </ul>
          {aboard && <p className="mt-9 flex flex-wrap gap-x-7 gap-y-1 border-t-2 border-dashed border-[#b9a77c] pt-4">{crew.owner && <button type="button" className="link" onClick={() => setEditing(true)}>Change the trip</button>}<Sure sure={crew.seats.length === 1 ? "Sure? The truck goes too" : "Sure? Get off"} act={() => void empty(crew.mine!)}>Get off this truck</Sure>{crew.owner && <Sure sure="Sure? It goes for everyone" act={() => void remove()}>Delete the truck</Sure>}</p>}
          <p className="mt-5 text-[0.95rem] leading-snug text-[#5b5548]">Only people with the link can see this truck.{crew.owner ? " You look after it, so you can empty any window." : ""}</p>
        </div>
      </Paper>
      {seat !== undefined && <SeatBox crew={crew} seat={seat} called={name ? calledBy(name) : typed} person={person} member={member} canSignIn={canSignIn} done={(next) => { setCrew(next); setProblem(""); }} close={() => setSeat(undefined)} />}
      {editing && <Edit crew={crew} done={setCrew} close={() => setEditing(false)} />}
      {sheet && <ShareSheet what="crew" name="our-truck" moment="crew" next={`/safarnama/crew/${crew.id}`} link={address} member={member} canSignIn={canSignIn} version={`${group ? group.width : 0}-${groupY}`} make={(size) => crewCard({ crew, photo: group, y: groupY, urdu: font }, size)} close={() => setSheet(false)}
        extra={<div className="space-y-2"><button type="button" className="quiet-button w-full justify-center" onClick={() => picker.current?.click()}>{group ? "Use another group photo" : "Add our group photo"}</button>{group && <label className="flex items-center gap-3 text-[0.95rem] font-semibold"><span className="whitespace-nowrap">Move it</span><input type="range" min="0" max="1" step="0.05" value={groupY} className="w-full accent-night" onChange={(e) => setGroupY(Number(e.target.value))} /></label>}<p className="text-[0.9rem] leading-snug text-muted">It goes in the big window, and never leaves your phone.</p><input ref={picker} type="file" accept="image/*" className="hidden" aria-label="Our group photo" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) openPhoto(file).then(setGroup, () => setNote("That picture can’t be opened here. Try a JPG.")); }} /></div>} />}
    </div>
  );
}
