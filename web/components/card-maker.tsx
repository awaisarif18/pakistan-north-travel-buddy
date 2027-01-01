"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { sheet as blank, SIZES, type Size } from "@/lib/cards/kit";
import { truckCard, windowOf, wordsFor, type Look, type Words } from "@/lib/cards/truck-card";
import { MONTHS } from "@/lib/season";
import { placesOf, regions, spotOf, spots, type Passport } from "@/lib/passport";
import { change, usePassport } from "@/lib/passport-store";
import { dropPhoto, keepPhoto, openPhoto, takePhoto } from "@/lib/photo-keep";
import { CARD as KEPT } from "@/lib/kept";
import { calledBy } from "@/lib/viewer";
import { People } from "./people";
import { ShareSheet, SizePick } from "./share-sheet";
import { TruckSwitch } from "./truck-switch";
import { Notice } from "./ui";

const CLOSEST = 4;
type Kind = "photo" | "traveler" | "place";
type Settings = { kind: Kind; slug: string; name: string; month: string; year: string; words: Words; night: boolean; size: Size; x: number; y: number; zoom: number };
const START: Settings = { kind: "traveler", slug: "hunza-valley", name: "", month: "", year: "", words: "follow", night: false, size: "story", x: 0.5, y: 0.5, zoom: 1 };
type Draw = Awaited<ReturnType<typeof truckCard>>;
const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

function kept(): Partial<Settings> {
  try { const s = JSON.parse(localStorage.getItem(KEPT) ?? "{}"); return s && typeof s === "object" && (!s.slug || spotOf(s.slug)) ? s : {}; } catch { return {}; }
}

/** The card maker: a picture, a place and a name on the back of a painted truck. What is on screen is the card itself. */
export function CardMaker({ mine, name, canSignIn, urdu }: { mine: Passport | null; name: string | null; canSignIn: boolean; urdu: string }) {
  const { ready, member, passport } = usePassport(mine), [s, setS] = useState<Settings>(START), [loaded, setLoaded] = useState(false), [photo, setPhoto] = useState<HTMLCanvasElement | null>(null), [problem, setProblem] = useState(""), [again, setAgain] = useState(false), [finished, setFinished] = useState(false), [drawn, setDrawn] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null), picker = useRef<HTMLInputElement>(null), opened = useRef(false), draw = useRef<Draw | null>(null), view = useRef({ x: 0.5, y: 0.5, zoom: 1 }), frame = useRef(0), beads = useRef({ swing: 0, speed: 0, all: true });
  const person = passport.person ?? 1, spot = spotOf(s.slug)!, set = (next: Partial<Settings>) => setS((was) => ({ ...was, ...next }));
  const years = useMemo(() => Array.from({ length: 40 }, (_, i) => String(new Date().getFullYear() - i)), []);
  const been = placesOf(Object.keys(passport.visits));

  useEffect(() => { // Once: what was being made before signing in, else a good start for this person.
    if (!ready || loaded || opened.current) return;
    opened.current = true; // Only once: the photo that waited can be taken out a single time.
    const query = new URLSearchParams(location.search), was = kept(), asked = query.get("place"), latest = Object.keys(passport.visits).at(-1);
    const first = { ...START, year: String(new Date().getFullYear()), ...(latest && spotOf(latest) && { slug: latest }), ...was, ...(asked && spotOf(asked) && { slug: asked }), name: was.name || (name ? calledBy(name) : "") };
    setS(first);
    view.current = { x: first.x, y: first.y, zoom: first.zoom };
    setLoaded(true);
    const back = query.has("back");
    if (query.size) history.replaceState(null, "", "/safarnama/card");
    void takePhoto("card", back && first.kind === "photo").then((image) => {
      if (image) setPhoto(image);
      else if (back && first.kind === "photo") setAgain(true);
      if (back && (image || first.kind !== "photo")) setFinished(true);
    });
  }, [ready, loaded, name, passport.visits]);
  useEffect(() => { if (loaded) try { localStorage.setItem(KEPT, JSON.stringify(s)); } catch { /* It lasts as long as the page. */ } }, [s, loaded]);

  useEffect(() => { // A guest joins from the finished card, which leaves the page. Kept now, so that a slow phone has time for it.
    if (!finished || member || s.kind !== "photo" || !photo) return;
    keepPhoto(photo);
    return dropPhoto;
  }, [finished, member, s.kind, photo]);

  const look = useMemo((): Look => ({
    spot, name: s.name, when: [s.year && s.month ? MONTHS[Number(s.month)]!.slice(0, 3).toUpperCase() : "", s.year].filter(Boolean).join(" "), words: s.words, night: s.night, urdu,
    picture: s.kind === "photo" ? { kind: "photo", image: photo, x: s.x, y: s.y, zoom: s.zoom } : s.kind === "traveler" ? { kind: "traveler", person } : { kind: "place" },
  }), [spot, s, photo, person, urdu]);
  // One frame: the whole card when something changed, and only the beads while they swing themselves to rest.
  const frameOf = () => {
    frame.current = 0;
    const g = canvas.current?.getContext("2d"), b = beads.current;
    if (!g || !draw.current) return;
    b.speed = (b.speed - b.swing * 0.045) * 0.945;
    b.swing += b.speed;
    const rest = Math.abs(b.swing) + Math.abs(b.speed) < 0.05;
    if (rest) b.swing = b.speed = 0;
    draw.current(g, view.current, b.swing, !b.all);
    b.all = false;
    if (!rest) frame.current = requestAnimationFrame(frameOf);
  };
  const paint = () => { beads.current.all = true; frame.current ||= requestAnimationFrame(frameOf); };
  const nudge = (force: number) => { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; const b = beads.current; b.speed = between(b.speed + force, -2.2, 2.2); frame.current ||= requestAnimationFrame(frameOf); };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // Everything but the position of the photo makes a new truck; the photo alone only moves under it.
  const truckKey = JSON.stringify([s.kind, s.slug, s.name, s.month, s.year, s.words, s.night, s.size, person]);
  useEffect(() => {
    if (!loaded) return;
    let gone = false;
    const timer = setTimeout(() => { truckCard(look, s.size).then((made) => { if (gone) return; draw.current = made; setDrawn(true); paint(); nudge(beads.current.swing > 0 ? -1.1 : 1.1); }, () => !gone && setProblem("The truck could not be loaded. Check your connection and try again.")); }, draw.current ? 90 : 0);
    return () => { gone = true; clearTimeout(timer); };
  }, [truckKey, photo, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (file?: File) => {
    if (!file) return;
    setProblem(""); setAgain(false);
    try { const image = await openPhoto(file); view.current = { x: 0.5, y: 0.5, zoom: 1 }; setPhoto(image); set({ kind: "photo", x: 0.5, y: 0.5, zoom: 1 }); } catch { setProblem("That picture can’t be opened here. Try a JPG or a screenshot of it."); }
  };

  // Moving the photo in its window, with a finger, two fingers, the mouse or the arrow keys.
  const fingers = useRef(new Map<number, { x: number; y: number }>()), movable = s.kind === "photo" && !!photo;
  const shift = (dx: number, dy: number) => { // In the card's own pixels.
    if (!photo) return;
    const hole = windowOf(s.size), v = view.current, k = Math.max(hole.w / photo.width, hole.h / photo.height) * v.zoom, wide = photo.width * k - hole.w, high = photo.height * k - hole.h;
    view.current = { ...v, x: wide > 1 ? between(v.x - dx / wide, 0, 1) : 0.5, y: high > 1 ? between(v.y - dy / high, 0, 1) : 0.5 };
    paint(); nudge(between(dx * 0.012, -0.5, 0.5));
  };
  const closer = (zoom: number) => { view.current = { ...view.current, zoom: between(zoom, 1, CLOSEST) }; paint(); };
  const settle = () => set(view.current);
  const inside = (e: React.PointerEvent) => { const b = canvas.current!.getBoundingClientRect(), k = SIZES[s.size].w / b.width, h = windowOf(s.size), x = (e.clientX - b.left) * k, y = (e.clientY - b.top) * k; return { x, y, in: x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h }; };
  const down = (e: React.PointerEvent) => { const p = inside(e); if (!p.in) return; if (s.kind === "photo" && !photo) { picker.current?.click(); return; } if (movable) { fingers.current.set(e.pointerId, p); canvas.current!.setPointerCapture(e.pointerId); } };
  const move = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId), now = inside(e);
    if (!was) return;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) closer(view.current.zoom * (Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y))));
    else shift(now.x - was.x, now.y - was.y);
    fingers.current.set(e.pointerId, now);
  };
  const up = (e: React.PointerEvent) => { if (fingers.current.delete(e.pointerId) && !fingers.current.size) settle(); };
  const keys = (e: React.KeyboardEvent) => { const by = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]; if (by && movable) { e.preventDefault(); shift(by[0]!, by[1]!); settle(); } };

  const waits = s.kind === "photo" && !photo, { w, h } = SIZES[s.size];
  const make = async (size: Size) => { const [c, g] = blank(size), made = await truckCard(look, size); made(g, view.current); return c; };
  const radio = (group: string, value: string, on: boolean, pick: () => void, label: string) => <label key={value} className="chip"><input type="radio" name={group} className="sr-only" checked={on} onChange={pick} onClick={group === "kind" && value === "photo" ? () => (!photo || on) && picker.current?.click() : undefined} />{label}</label>;
  return (
    <div className="mx-auto max-w-[72rem] px-4 pb-28 pt-5 sm:px-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-14 lg:pb-16 lg:pt-10">
      <h1 className="sr-only">Your truck card</h1>
      <div className="mb-5 lg:col-span-2 lg:mb-8"><TruckSwitch /></div>
      <div className="grid place-items-center lg:sticky lg:top-6 lg:self-start">
        <div className="relative" style={{ width: `min(100%, calc(${s.size === "story" ? "max(23rem, 54svh)" : "max(21rem, 48svh)"} * ${w / h}))` }}>
          <canvas ref={canvas} width={w} height={h} tabIndex={movable ? 0 : -1} role="img" aria-label={`A painted truck with the name ${s.name || "Musafir"} on it, at ${spot.name}`} className={`block h-auto w-full rounded-2xl bg-[#2b2a5a] shadow-lift ${movable ? "cursor-grab" : ""}`} style={{ touchAction: movable ? "none" : "auto" }} onPointerDown={down} onPointerMove={(e) => { if (e.pointerType === "mouse") nudge(between(e.movementX * 0.012, -0.4, 0.4)); move(e); }} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} />
          {!drawn && !problem && <p role="status" className="absolute inset-0 grid place-items-center font-semibold text-white">Painting your truck…</p>}
          {waits && drawn && <button type="button" className="solid-button absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${((windowOf(s.size).y + windowOf(s.size).h / 2) / h) * 100}%` }} onClick={() => picker.current?.click()}>Choose a photo</button>}
        </div>
        {movable && <label className="mt-3 flex w-full max-w-80 items-center gap-3 text-[0.95rem] font-semibold"><span className="whitespace-nowrap">Drag to move. Closer</span><input type="range" min="1" max={CLOSEST} step="0.05" value={s.zoom} className="w-full accent-night" onChange={(e) => { closer(Number(e.target.value)); settle(); }} /></label>}
      </div>

      <div className="mt-6 space-y-6 lg:mt-0">
        {problem && <Notice tone="error">{problem}</Notice>}
        {again && <Notice tone="warning">You’re in. Please choose your photo once more: it never left your phone, so we couldn’t keep it for you.</Notice>}
        <fieldset>
          <legend className="mb-2 font-bold">Who is on it?</legend>
          <div className="grid grid-cols-3 gap-2">{radio("kind", "photo", s.kind === "photo", () => set({ kind: "photo" }), "My photo")}{radio("kind", "traveler", s.kind === "traveler", () => set({ kind: "traveler" }), "Painted me")}{radio("kind", "place", s.kind === "place", () => set({ kind: "place", words: s.words === "follow" ? "north" : s.words }), "Just the place")}</div>
          <input ref={picker} type="file" accept="image/*" className="hidden" aria-label="Your photo" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
          {s.kind === "photo" && <p className="mt-2 text-[0.95rem] leading-snug text-muted">Your photo stays on your phone. The card is painted here, and we never receive it.{photo && <> <button type="button" className="link" onClick={() => picker.current?.click()}>Use another</button></>}</p>}
          {s.kind === "traveler" && <div className="mt-3"><People person={person} pick={(p) => change({ person: p })} /></div>}
        </fieldset>
        <label className="block"><span className="mb-2 block font-bold">Name on the truck</span><input className="field" value={s.name} maxLength={40} autoComplete="given-name" placeholder="Your name, or your group’s" onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="block"><span className="mb-2 block font-bold">Where?</span>
          <select className="field" value={s.slug} onChange={(e) => set({ slug: e.target.value })}>
            {been.length > 0 && <optgroup label="Places you’ve painted">{been.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</optgroup>}
            {regions.map((r) => { const rest = spots.filter((p) => p.region === r.slug && !(p.slug in passport.visits)); return rest.length > 0 && <optgroup key={r.slug} label={r.name}>{rest.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</optgroup>; })}
          </select>
          {ready && !(s.slug in passport.visits) && <button type="button" className="link mt-2" onClick={() => change({ add: { [s.slug]: null } })}>Paint {spot.short} on my map too</button>}
        </label>
        <fieldset><legend className="mb-2 font-bold">When? <span className="font-medium text-muted">If you like</span></legend>
          <div className="grid grid-cols-2 gap-2">
            <select className="field" aria-label="Month" value={s.month} disabled={!s.year} onChange={(e) => set({ month: e.target.value })}><option value="">Any month</option>{MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>
            <select className="field" aria-label="Year" value={s.year} onChange={(e) => set({ year: e.target.value })}><option value="">No year</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
          </div>
        </fieldset>
        <fieldset><legend className="mb-2 font-bold">What does it say?</legend>
          <div className="grid gap-2">{(["follow", "north", "five"] as const).map((v) => { const [small, large] = wordsFor(v, spot); return radio("words", v, s.words === v, () => set({ words: v }), v === "north" ? large : v === "follow" ? `${small} ${large}` : large); })}</div>
        </fieldset>
        <div className="grid grid-cols-2 gap-6">
          <fieldset><legend className="mb-2 font-bold">Light</legend><div className="grid grid-cols-2 gap-2">{radio("light", "day", !s.night, () => set({ night: false }), "Day")}{radio("light", "dusk", s.night, () => set({ night: true }), "Dusk")}</div></fieldset>
          <div><p className="mb-2 font-bold">Shape</p><SizePick size={s.size} pick={(size) => set({ size })} /></div>
        </div>
        <div className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:bg-paper/95 max-lg:px-4 max-lg:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:pt-3 max-lg:shadow-[0_-8px_24px_rgb(12_26_51/0.12)]">
          <button type="button" className="solid-button w-full text-lg" disabled={!drawn || waits} onClick={() => setFinished(true)}>{waits ? "Choose a photo first" : "My card is ready"}</button>
        </div>
      </div>
      {finished && !waits && <ShareSheet what={s.kind === "place" ? "place" : "me"} start={s.size} name={`truck-${spot.slug}`} next="/safarnama/card?back=1" member={member} canSignIn={canSignIn} make={make} close={() => setFinished(false)} />}
    </div>
  );
}
