"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ADDRESS, fileOf, SIZES, type Size } from "@/lib/cards/kit";
import { count, countEvent, signUpLink, type Moment } from "@/lib/invite";
import { SignIn } from "./sign-in";

type What = "map" | "me" | "place" | "pakka" | "stamps" | "badges" | "badge" | "together" | "crew" | "page";
const TITLE: Record<What, string> = { map: "Your map", me: "Your truck card", place: "Your truck card", pakka: "Your list", stamps: "Your stamps", badges: "Your badges", badge: "Your badge", together: "Painted together", crew: "Our truck", page: "Your trip page" };

/** Two shapes to choose from, for a story or a post. */
export function SizePick({ size, pick }: { size: Size; pick: (size: Size) => void }) {
  return <div role="group" aria-label="Shape" className="grid grid-cols-2 gap-2">{(["story", "post"] as const).map((s) => <button key={s} type="button" aria-pressed={size === s} className="chip" onClick={() => pick(s)}>{s === "story" ? "Story" : "Post"}</button>)}</div>;
}

/**
 * The finished picture, ready before anyone taps Share: an iPhone only opens its share sheet straight from a tap. A guest sees the
 * picture too, and joins to take it.
 */
export function ShareSheet({ what, make, name, next, member, canSignIn, start = "story", link, moment = "passport", extra, version, close }: { what: What; make: (size: Size) => Promise<HTMLCanvasElement>; name: string; next: string; member: boolean; canSignIn: boolean; start?: Size; /** What "Copy the link" copies, if not the passport. */ link?: string; moment?: Moment; /** Something to change on the picture, and a mark that changes with it. */ extra?: ReactNode; version?: string | number; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), clicked = useRef(false), [size, setSize] = useState<Size>(start), [ready, setReady] = useState<{ file: File; url: string; size: Size } | null>(null), [note, setNote] = useState("");
  const mayTake = member || !canSignIn, maker = useRef(make);
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  maker.current = make;
  useEffect(() => { if (!mayTake) count(moment, "shown"); }, [mayTake, moment]);
  useEffect(() => {
    let gone = false, url = "";
    setNote("");
    maker.current(size).then((canvas) => fileOf(canvas, name)).then((file) => { if (gone) return; url = URL.createObjectURL(file); setReady({ file, url, size }); }).catch(() => !gone && setNote("The picture could not be made. Close this and try again."));
    return () => { gone = true; if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  }, [size, name, version]);
  const now = ready?.size === size ? ready : null, canShare = !!now && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [now.file] });
  const share = async () => {
    if (!now) return;
    try { await navigator.share({ files: [now.file] }); countEvent(`shared-${what}`); setNote("Shared. Shukriya!"); } catch (error) { if ((error as Error).name !== "AbortError") setNote("Your phone could not open its share menu. Save the picture instead."); }
  };
  const join = () => { if (!clicked.current) { clicked.current = true; count(moment, "clicked"); } };
  const copy = () => navigator.clipboard.writeText(link ?? `https://${ADDRESS}/safarnama`).then(() => setNote("Link copied. Add it to your story as a link sticker."), () => setNote(`The link is ${link ?? `${ADDRESS}/safarnama`}`));
  return (
    <dialog ref={box} tabIndex={-1} data-wide aria-labelledby="share-title" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <div className="gap-7 p-4 sm:p-6 md:grid md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid place-items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {now ? <img src={now.url} alt={`${TITLE[what]}, as a picture`} className="max-h-[50dvh] w-auto max-w-full rounded-2xl shadow-lift md:max-h-[76dvh]" /> : <div role="status" className="grid h-[50dvh] max-w-full animate-pulse place-items-center rounded-2xl bg-ice font-semibold text-muted motion-reduce:animate-none md:h-[70dvh]" style={{ aspectRatio: SIZES[size].w / SIZES[size].h }}>Painting…</div>}
        </div>
        <div className="mt-4 flex flex-col gap-3 md:mt-0 md:justify-center">
          <h2 id="share-title" className="display text-[1.5rem]">{mayTake ? TITLE[what] : "Ready. Join free to take it"}</h2>
          <SizePick size={size} pick={setSize} />
          {extra}
          {mayTake ? (
            <>
              {canShare && <button type="button" className="solid-button text-lg" onClick={share}>Share</button>}
              <a href={now?.url} download={now?.file.name} aria-disabled={!now} className={`${canShare ? "quiet-button justify-center" : "solid-button text-lg"} ${now ? "" : "pointer-events-none opacity-50"}`} onClick={() => { countEvent(`saved-${what}`); setNote("Saved. If nothing happened, press and hold the picture."); }}>Save picture</a>
              <button type="button" className="link self-start py-1 text-left" onClick={copy}>Copy the link for your story</button>
            </>
          ) : (
            <div onClickCapture={(e) => { if ((e.target as Element).closest("button, a")) join(); }} className="space-y-2.5">
              <p className="leading-snug text-muted">Your passport is free. It keeps your map on every phone, and nothing you made here is lost.</p>
              <SignIn next={next} from={moment} wide />
              <Link href={signUpLink(next, moment, true)} className="quiet-button w-full justify-center">Use email instead</Link>
            </div>
          )}
          <p role="status" className="text-[0.95rem] font-semibold empty:hidden">{note}</p>
          <button type="button" onClick={() => box.current?.close()} className="self-start rounded-lg py-1.5 font-semibold text-muted hover:text-ink">Close</button>
        </div>
      </div>
    </dialog>
  );
}
