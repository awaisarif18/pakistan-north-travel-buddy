"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { tripCard } from "@/lib/cards/trip-card";
import { artOf } from "@/lib/cards/truck-card";
import { cardName } from "@/lib/kept";
import { lookUp } from "@/lib/lookup";
import { FIRST, placesOf, spotOf, type Passport } from "@/lib/passport";
import { change, usePassport } from "@/lib/passport-store";
import { dropPhoto, keepPhoto, openPhoto, readPhoto } from "@/lib/photo-keep";
import { inviteTo, monthOf, MOST_PHOTOS, photoAt, TITLE_ROOM, titleFor, type TripPage, type TripPageItem } from "@/lib/trip-page";
import type { Trip } from "@/lib/types";
import { calledBy } from "@/lib/viewer";
import { Offer } from "./invite";
import { Head, Paper } from "./passport-parts";
import { cutFor, MIDDLE, PhotoBox, type Item } from "./photo-box";
import { ShareSheet } from "./share-sheet";
import { Stamp } from "./stamp";
import { Sure } from "./sure";
import { WhenPick, whenOf } from "./trip-fields";
import { TripSheet } from "./trip-sheet";
import { BookSwitch } from "./truck-switch";
import { Notice } from "./ui";

const KEPT = "north-trip", LATER = 700, AGAIN = 6000, LOST = "That didn’t work. Check your connection and try again.";
type Words = { title: string; called: string; year: string; month: string; km: number | null };
type Waiting = Words & { items: { place: string; caption: string; photo: boolean }[] };
let keys = 0;
/** The photos that waited while someone joined. They go only when they are safe, or no longer wanted. */
const clear = () => [1, 2, 3].forEach((n) => dropPhoto(`trip-${n}`));

/** Sends a page as it is. A photo goes along only when it is new. Gives the page as it was kept, or why it could not be. */
async function send(words: Words, items: Item[], id?: string): Promise<TripPage | { problem: string; final: boolean }> {
  const body = JSON.stringify({ title: words.title, called: words.called.trim() || "A traveler", when: whenOf(words), km: words.km, items: items.map((i) => ({ id: i.id, place: i.place, caption: i.caption, keep: i.kind === "kept", photo: i.kind === "new" ? i.src.split(",")[1] : null })) });
  const response = await fetch(`/api/pages${id ? `/${id}` : ""}`, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 60_000 }).catch(() => null), answer = await response?.json().catch(() => null);
  return response?.ok ? (answer as TripPage) : { problem: answer?.error?.message ?? LOST, final: !!response && response.status < 500 };
}

/** What makes two states of a page the same. */
const markOf = (words: Words, items: Item[]) => JSON.stringify([words, items.map((i) => [i.place, i.caption, i.src])]);

/**
 * Making a trip page, and changing one that is kept. A new page is saved when its owner says so; from then on every change is. Someone
 * can also take only the picture, and then no photo leaves their phone.
 */
export function TripMaker({ saved, pages = [], mine, name, canSignIn }: { saved?: TripPage; pages?: TripPageItem[]; mine: Passport | null; name: string | null; canSignIn: boolean }) {
  const router = useRouter(), { ready, member, passport } = usePassport(mine), id = saved?.id;
  const [words, setWords] = useState<Words>({ title: saved?.title ?? "", called: saved?.called ?? (name ? calledBy(name) : ""), year: saved?.when?.slice(0, 4) ?? "", month: saved?.when?.slice(5) ?? "", km: saved?.km ?? null });
  const [items, setItems] = useState<Item[]>(() => (saved?.items ?? []).map((i) => ({ key: ++keys, id: i.id, place: i.place, caption: i.caption, kind: i.photo ? "kept" : "art", src: i.photo ? photoAt(id!, i) : artOf(i.place) })));
  const [open, setOpen] = useState<number[]>([]), [sheet, setSheet] = useState(false), [joining, setJoining] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), [note, setNote] = useState(""), [state, setState] = useState<"" | "saving" | "saved">(""), [link, setLink] = useState(saved?.link ?? null);
  const picker = useRef<HTMLInputElement>(null), join = useRef<HTMLDialogElement>(null), started = useRef(false), [loaded, setLoaded] = useState(!!saved);
  const set = (next: Partial<Words>) => setWords((was) => ({ ...was, ...next }));
  const title = words.title.trim() || spotOf(items[0]?.place ?? "")?.short || "Your trip", shown = { title, called: words.called, when: whenOf(words), km: words.km, items };
  const now = useRef({ words: { ...words, title }, items });
  now.current = { words: { ...words, title }, items };

  /** The next place to offer: where they have been lately, then the best-known ones. It is only a start, and the box asks. */
  const nextPlace = (taken: string[]) => [...Object.keys(passport.visits).reverse(), ...FIRST].find((s) => spotOf(s) && !taken.includes(s))!;
  const add = (files: File[]) => void (async () => {
    setProblem("");
    const some = files.slice(0, MOST_PHOTOS - items.length), made: Item[] = [], taken = items.map((i) => i.place);
    for (const file of some) try { const full = await openPhoto(file), place = nextPlace(taken); taken.push(place); made.push({ key: ++keys, place, caption: "", kind: "new", src: cutFor(full, MIDDLE), full, view: MIDDLE }); } catch { setProblem("One picture can’t be opened here. Try a JPG or a screenshot of it."); }
    if (files.length > some.length) setNote(`A page has room for ${MOST_PHOTOS} photos.`);
    setItems((was) => [...was, ...made].slice(0, MOST_PHOTOS)); setOpen(made.map((i) => i.key));
  })();
  const addPainting = () => { const place = nextPlace(items.map((i) => i.place)), item: Item = { key: ++keys, place, caption: "", kind: "art", src: artOf(place) }; setItems((was) => [...was, item]); setOpen([item.key]); };

  const keep = async (w = now.current.words, list = now.current.items) => {
    setBusy(true); setProblem("");
    const answer = await send(w, list);
    if ("problem" in answer) { setBusy(false); setProblem(answer.problem); return; }
    try { localStorage.removeItem(KEPT); } catch { /* Nothing was kept. */ }
    clear();
    router.push(`/safarnama/trip/${answer.id}`);
  };
  useEffect(() => { // Once: what was being made before joining, or a trip that was planned here.
    if (!ready || loaded || started.current) return;
    started.current = true;
    const query = new URLSearchParams(location.search), back = query.has("keep") || query.has("share"), trip = query.get("trip"), place = query.get("place") ?? "";
    if (location.search) history.replaceState(null, "", "/safarnama/trip");
    void (async () => {
      let kept: Waiting | null = null;
      if (!trip && !place) try { kept = JSON.parse(localStorage.getItem(KEPT) ?? "null"); } catch { /* Nothing was kept. */ }
      let w: Words = { ...words, called: words.called || cardName(), year: String(new Date().getFullYear()) }, list: Item[] = [], lost = false;
      if (kept && Array.isArray(kept.items)) {
        const { items: was, ...rest } = kept;
        w = { ...w, ...rest, called: rest.called || w.called };
        for (const [i, k] of was.slice(0, MOST_PHOTOS).entries()) {
          if (!spotOf(k.place)) continue;
          const photo = k.photo && back ? await readPhoto(`trip-${i + 1}`, true) : null;
          if (k.photo && !photo) lost = true;
          list.push({ key: ++keys, place: k.place, caption: k.caption, ...(photo ? { kind: "new", src: cutFor(photo, MIDDLE), full: photo, view: MIDDLE } : { kind: "art", src: artOf(k.place) }) });
        }
      } else if (trip) {
        const plan = await fetch(`/api/trips/${encodeURIComponent(trip)}`).then((r) => (r.ok ? (r.json() as Promise<Trip>) : null), () => null);
        if (plan) {
          const { destination, days } = plan.preferences, found = [destination, ...plan.days.map((d) => d.place)].map((n) => lookUp(n)?.slug ?? "").filter((s, i, all) => spotOf(s) && all.indexOf(s) === i).slice(0, MOST_PHOTOS);
          w = { ...w, title: titleFor(destination, days), km: Number(plan.header.metrics.find((m) => m.label.startsWith("Road"))?.value.replace(/\D/g, "")) || null, ...(plan.start_date && { year: plan.start_date.slice(0, 4), month: plan.start_date.slice(5, 7) }) };
          list = found.map((s) => ({ key: ++keys, place: s, caption: "", kind: "art", src: artOf(s) }));
        }
      } else if (spotOf(place)) list = [{ key: ++keys, place, caption: "", kind: "art", src: artOf(place) }];
      setWords(w); setItems(list); setLoaded(true);
      if (lost && back) setNote("You’re in. Please choose your photos once more: they never left your phone, so we couldn’t keep them for you.");
      else if (member && list.length && query.has("keep")) void keep({ ...w, title: w.title.trim() || spotOf(list[0]!.place)!.short }, list);
      else if (list.length && query.has("share")) setSheet(true);
    })();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // A page that is not kept yet is remembered in this browser, without its photos.
    if (saved || !loaded || busy) return;
    try { if (items.length || words.title) localStorage.setItem(KEPT, JSON.stringify({ ...words, items: items.map((i) => ({ place: i.place, caption: i.caption, photo: i.kind === "new" })) } satisfies Waiting)); else localStorage.removeItem(KEPT); } catch { /* It lasts as long as the page. */ }
  }, [words, items, loaded, saved, busy]);
  const waits = !member && (joining || sheet);
  useEffect(() => { // A guest joins from here, which leaves the page. Their photos are put by now, so that a slow phone has time for it.
    if (!waits) return;
    const mineToo = now.current.items.flatMap((i, n) => (i.kind === "new" ? [{ n: n + 1, i }] : []));
    for (const { n, i } of mineToo) keepPhoto(i.src, `trip-${n}`);
    return () => mineToo.forEach(({ n }) => dropPhoto(`trip-${n}`));
  }, [waits]);
  useEffect(() => { if (joining) { join.current?.showModal(); join.current?.focus(); } }, [joining]);

  // A kept page: every change goes to the account, one after the other.
  const sent = useRef(markOf(now.current.words, items)), line = useRef(Promise.resolve()), again = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = () => (line.current = line.current.then(async () => {
    const { words: w, items: list } = now.current, mark = markOf(w, list);
    if (mark === sent.current || !list.length) return;
    setState("saving");
    const answer = await send(w, list, id);
    if ("problem" in answer) { setState(""); setProblem(answer.problem); if (!answer.final) again.current = setTimeout(save, AGAIN); return; }
    sent.current = mark; setProblem(""); setState("saved");
    const known = (i: Item): Item => { const n = list.findIndex((x) => x.key === i.key), was = list[n]; return was ? { ...i, id: answer.items[n]!.id, kind: i.kind === "new" && i.src === was.src ? "kept" : i.kind } : i; };
    now.current = { ...now.current, items: now.current.items.map(known) };
    setItems((was) => was.map(known));
  }));
  const mark = useMemo(() => markOf({ ...words, title }, items), [words, title, items]);
  useEffect(() => {
    if (!id || mark === sent.current) return;
    const timer = setTimeout(save, LATER);
    return () => { clearTimeout(timer); clearTimeout(again.current); };
  }, [mark, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!id) return; const leave = () => { if (mark !== sent.current) void save(); }; addEventListener("pagehide", leave); return () => removeEventListener("pagehide", leave); }, [mark, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const address = link && typeof location !== "undefined" ? `${location.origin}/safarnama/trip/${link}` : "";
  const turn = async (on: boolean) => { setNote(""); await save(); const r = await fetch(`/api/pages/${id}/link`, { method: on ? "POST" : "DELETE" }).catch(() => null); if (!r?.ok) return setProblem(LOST); setLink(((await r.json()) as TripPage).link ?? null); setNote(on ? "Your link is on." : "Taken back. The old link shows nothing any more."); };
  const copy = () => navigator.clipboard.writeText(address).then(() => setNote("Link copied."), () => setNote(address));
  const pass = async () => { try { if (!navigator.share) throw new Error("none"); await navigator.share({ title, text: inviteTo({ title, items: items as never }), url: address }); } catch (error) { if ((error as Error).name !== "AbortError") await copy(); } };
  const remove = async () => { const r = await fetch(`/api/pages/${id}`, { method: "DELETE" }).catch(() => null); if (r?.ok) { sent.current = mark; router.push("/safarnama/trip"); } else setProblem(LOST); };

  const at = items.findIndex((i) => i.key === open[0]), missing = placesOf(items.map((i) => i.place)).filter((s, i, all) => !(s.slug in passport.visits) && all.indexOf(s) === i), photos = items.some((i) => i.kind !== "art");
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-stretch">
      <div className="desk"><div className="memo-desk lg:sticky lg:top-0"><TripSheet page={shown} pick={(i) => setOpen([items[i]!.key])} add={() => picker.current?.click()} /></div></div>
      <Paper>
        <div className="mx-auto max-w-[36rem] px-4 pb-16 pt-6 sm:px-8 sm:pt-9">
          <BookSwitch />
          <input ref={picker} type="file" accept="image/*" multiple className="hidden" aria-label="Your photos" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
          {pages.length > 0 && (
            <section aria-labelledby="mine" className="pt-8"><Head id="mine" urdu="آپ کے سفر">Your trip pages</Head>
              <ul className="mt-3 divide-y-2 divide-dashed divide-[#b9a77c]">{pages.map((p) => <li key={p.id}><Link href={`/safarnama/trip/${p.id}`} className="group flex items-center justify-between gap-4 py-3.5"><span className="min-w-0"><span className="block truncate text-[1.2rem] font-extrabold leading-tight group-hover:underline">{p.title}</span><span className="text-[0.95rem] text-[#5b5548]">{[monthOf(p.when), p.linked && "link is on"].filter(Boolean).join(", ") || placesOf(p.places).map((s) => s.short).join(", ")}</span></span><span aria-hidden className="flex shrink-0 -space-x-3">{placesOf(p.places).map((s, i) => <Stamp key={i} spot={s} small when={p.when} className="size-14" />)}</span></Link></li>)}</ul>
            </section>
          )}
          <section aria-labelledby="make" className="pt-8"><Head id="make" urdu={saved ? "میرا سفر" : "یادیں"}>{saved ? "Your trip page" : pages.length ? "Make another" : "Three photos, one trip"}</Head>
            {!saved && <p className="mt-2 text-[1.05rem]">Pick up to three photos. Each gets its place’s stamp and a few words of yours.</p>}
            {problem && <div className="mt-4"><Notice tone="error">{problem}</Notice></div>}
            {note && <p role="status" className="mt-4 break-words rounded-xl bg-white/80 px-4 py-3 font-semibold">{note}</p>}
            <div className="mt-5 space-y-5">
              {items.length < MOST_PHOTOS ? <div className="grid gap-2.5 sm:grid-cols-2"><button type="button" className={`${items.length ? "quiet-button justify-center" : "solid-button text-lg"} whitespace-nowrap`} onClick={() => picker.current?.click()}>{items.length ? "Add a photo" : "Choose photos"}</button><button type="button" className="quiet-button justify-center whitespace-nowrap" onClick={addPainting}>{items.length ? "Add a painting" : "Use our paintings"}</button></div>
                : <p className="font-semibold text-[#5b5548]">Tap a photo on the page to change it.</p>}
              <label className="block"><span className="label mb-1.5 block text-[0.86rem]">What do you call this trip?</span><input className="field text-lg font-bold" value={words.title} maxLength={TITLE_ROOM} placeholder="Hunza in six days" onChange={(e) => set({ title: e.target.value })} /></label>
              <label className="block"><span className="label mb-1.5 block text-[0.86rem]">Whose trip?</span><input className="field" value={words.called} maxLength={40} placeholder="Your name, or your group’s" onChange={(e) => set({ called: e.target.value })} /></label>
              <WhenPick year={words.year} month={words.month} set={set} />
              {words.km && <p className="leading-snug">{words.km.toLocaleString("en")} km by road, from the trip you planned. <button type="button" className="link" onClick={() => set({ km: null })}>Leave it out</button></p>}
            </div>
            {ready && missing.length > 0 && <p className="mt-6 rounded-xl bg-white/75 px-4 py-3 leading-snug">{missing.map((s) => s.short).join(missing.length === 2 ? " and " : ", ")} {missing.length === 1 ? "isn’t" : "aren’t"} on your map yet. <button type="button" className="link" onClick={() => change({ add: Object.fromEntries(missing.map((s) => [s.slug, whenOf(words)])) })}>Paint {missing.length === 1 ? "it" : "them"}</button></p>}
            <div className="mt-6 grid gap-2.5">
              {saved ? <button type="button" className="solid-button text-lg" disabled={!items.length} onClick={() => setSheet(true)}>Share the picture</button>
                : <>{(member || canSignIn) ? <button type="button" className="solid-button text-lg" disabled={!loaded || busy || !items.length} onClick={() => (member ? void keep() : setJoining(true))}>{busy ? "Keeping it…" : items.length ? "Keep this page" : "Add a photo first"}</button> : <Notice>Accounts aren’t switched on here, so a page can’t be kept.</Notice>}
                  <button type="button" className="quiet-button justify-center disabled:opacity-50" disabled={!items.length || busy} onClick={() => setSheet(true)}>Only make the picture</button></>}
            </div>
            {!saved && <p className="mt-3.5 text-[0.95rem] leading-snug text-[#5b5548]">Keeping it saves the page and its photos in your account, for your eyes only. If you only make the picture, your photos stay on your phone.</p>}
            {saved && <p role="status" className="mt-2.5 min-h-6 text-[0.95rem] text-[#5b5548]">{!items.length ? "A page needs at least one photo, so this isn’t saved yet." : state === "saving" ? "Saving…" : state === "saved" ? "Saved." : "Changes are saved by themselves."}</p>}
          </section>
          {saved && (
            <section aria-labelledby="friends" className="pt-8"><Head id="friends" urdu="دوستوں کے لیے">{link ? "Your link is on" : "Show it to friends"}</Head>
              <p className="mt-2 leading-snug">{link ? "Anyone with the link can see this page and its photos. Search engines are asked to leave it out." : `Only you can see this page. Make a link, and whoever you send it to can see it${photos ? ", photos too" : ""}.`}</p>
              <div className="mt-4 grid gap-2.5">{link ? <><button type="button" className="solid-button" onClick={pass}>Send the link</button><div className="grid grid-cols-2 gap-2.5"><button type="button" className="quiet-button justify-center" onClick={copy}>Copy link</button><Link href={`/safarnama/trip/${link}`} className="quiet-button justify-center">See it</Link></div></> : <button type="button" className="quiet-button justify-center" onClick={() => void turn(true)}>Make a link</button>}</div>
              <p className="mt-8 flex flex-wrap gap-x-7 gap-y-1 border-t-2 border-dashed border-[#b9a77c] pt-4">{link && <Sure sure="Sure? It stops working" act={() => void turn(false)}>Take the link back</Sure>}<Sure sure="Sure? It can’t come back" act={() => void remove()}>Delete this page</Sure></p>
            </section>
          )}
        </div>
      </Paper>
      {at >= 0 && <PhotoBox key={open[0]} item={items[at]!} number={at + 1} of={items.length} visits={passport.visits} close={() => setOpen([])}
        done={(item) => { setItems((was) => was.map((i) => (i.key === item.key ? { ...i, ...item, id: i.id, ...(item.kind === "kept" && { kind: i.kind }) } : i))); setOpen((was) => was.slice(1)); }}
        move={(by) => setItems((was) => { const from = was.findIndex((i) => i.key === open[0]), next = [...was], [it] = next.splice(from, 1); next.splice(from + by, 0, it!); return next; })}
        remove={() => { setItems((was) => was.filter((i) => i.key !== open[0])); setOpen((was) => was.slice(1)); }} />}
      {joining && <dialog ref={join} tabIndex={-1} aria-labelledby="trip-join" className="invite-dialog" onClose={() => setJoining(false)} onClick={(e) => { if (e.target === join.current) join.current.close(); }}><Offer id="trip-join" moment="page" board={title} title="Your page is ready" text="Join free to keep it. Your photos and words come with you." next="/safarnama/trip?keep=1" close={() => join.current?.close()} /></dialog>}
      {sheet && <ShareSheet what="page" name="my-trip" moment="page" next={saved ? `/safarnama/trip/${id}` : "/safarnama/trip?share=1"} link={address || undefined} member={member} canSignIn={canSignIn} make={(size) => tripCard(shown, size)} close={() => { setSheet(false); clear(); }} />}
    </div>
  );
}
