"use client";
import { useEffect, useRef, useState } from "react";
import { setLink } from "@/lib/passport-store";
import { Notice } from "./ui";

/** A member's public page: what it shows, its link, and taking it back. */
export function LinkBox({ link, name, close }: { link: { id: string; name: string } | null; name: string; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [called, setCalled] = useState(link?.name ?? name), [busy, setBusy] = useState(false), [note, setNote] = useState(""), [failed, setFailed] = useState(false), [sure, setSure] = useState(false);
  const address = link ? `${location.origin}/p/${link.id}` : "";
  useEffect(() => { box.current?.showModal(); box.current?.focus(); }, []);
  const act = async (next: string | null) => { setBusy(true); setFailed(false); setNote(""); const ok = await setLink(next); setBusy(false); setSure(false); if (!ok) setFailed(true); else if (next === null) setNote("Taken back. The old link shows nothing now."); return ok; };
  const share = async () => { try { await navigator.share({ title: `${link!.name}’s passport of the north`, url: address }); } catch { /* They changed their mind. */ } };
  const copy = () => navigator.clipboard.writeText(address).then(() => setNote("Copied."), () => setNote(address));
  return (
    <dialog ref={box} tabIndex={-1} aria-labelledby="link-title" className="share-box" onClose={close} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <div className="space-y-4 p-5 sm:p-6">
        <h2 id="link-title" className="display text-[1.6rem]">{link ? "Your public page is on" : "Let friends see your map"}</h2>
        {link
          /* eslint-disable-next-line @next/next/no-img-element */
          ? <img src={`/p/${link.id}/card.jpg?own=${encodeURIComponent(link.name)}`} alt="How your link looks on WhatsApp" width={1200} height={630} className="w-full rounded-xl bg-ice shadow-lift" />
          : <p>Anyone with the link can see your map, stamps and badges, and compare them with their own.</p>}
        <label className="block"><span className="label mb-1.5 block text-[0.84rem]">Name on the page</span><span className="flex gap-2"><input className="field" value={called} maxLength={40} onChange={(e) => setCalled(e.target.value)} />{link && called.trim() && called.trim() !== link.name && <button type="button" className="quiet-button shrink-0" disabled={busy} onClick={() => void act(called)}>Save</button>}</span></label>
        <ul className="space-y-1 text-[0.97rem]"><li><strong>Shows:</strong> this name, your traveler, places, stamps and badges.</li><li><strong>Never shows:</strong> your months, your list for the year, or your email.</li></ul>
        {failed && <Notice tone="error">That didn’t work. Please try again.</Notice>}
        {link ? (
          <>
            <div className="grid gap-2">{typeof navigator !== "undefined" && "share" in navigator && <button type="button" className="solid-button text-lg" onClick={share}>Send the link</button>}<div className="grid grid-cols-2 gap-2"><button type="button" className="quiet-button justify-center" onClick={copy}>Copy link</button><a href={`/p/${link.id}`} className="quiet-button justify-center">Open page</a></div></div>
            <button type="button" className={`rounded-lg py-1 font-semibold ${sure ? "text-ember" : "text-muted hover:text-ink"}`} disabled={busy} onClick={() => (sure ? void act(null) : setSure(true))}>{sure ? "Sure? The link will stop working" : "Take the link back"}</button>
          </>
        ) : <button type="button" className="solid-button w-full text-lg" disabled={busy || !called.trim()} onClick={() => void act(called)}>{busy ? "Making it…" : "Make my link"}</button>}
        <p role="status" className="break-all font-semibold empty:hidden">{note}</p>
        <button type="button" className="block rounded-lg py-1 font-semibold text-muted hover:text-ink" onClick={() => box.current?.close()}>Close</button>
      </div>
    </dialog>
  );
}
