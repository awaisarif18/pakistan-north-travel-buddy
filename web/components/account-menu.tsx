"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isKept } from "@/lib/kept";
import { whoIsHere, type Visitor } from "@/lib/viewer";
import { signOut } from "./sign-in";
import { BackAgain } from "./invite";

const PAGES = /^\/(?:sign(?:in|up)|forgot|reset)/;
export const initials = (name: string) => name.trim().split(/\s+/).map((w) => w[0]).filter((_, i, all) => i === 0 || i === all.length - 1).join("").toUpperCase();

/** Signed in: your menu, with Sign out. Signed out: Sign in and Sign up. Pages built ahead ask who is here; the others already know. */
export function AccountMenu({ known, compact = false }: { known?: Visitor; compact?: boolean }) {
  const path = usePathname(), menu = useRef<HTMLDivElement>(null);
  const [visitor, setVisitor] = useState<Visitor | null>(known ?? null), [failed, setFailed] = useState(false);
  useEffect(() => { if (!known) whoIsHere().then(setVisitor, () => {}); }, [known]);
  useEffect(() => { // Places ticked before joining are taken into the account on whichever page comes first.
    if (visitor?.name && isKept()) void import("@/lib/passport-store").then((store) => store.open(), () => {});
  }, [visitor]);
  useEffect(() => { if (menu.current?.matches(":popover-open")) menu.current.hidePopover(); }, [path]);
  if (!visitor) return <span className="w-[4.6rem]" />; // Room kept, so the header does not jump.
  if (visitor.name)
    return (
      <>
        <button type="button" popoverTarget="account-menu" aria-label={`Your account, ${visitor.name}`} className="ml-1.5 grid size-9 shrink-0 place-items-center rounded-full bg-glow text-[0.9rem] font-extrabold text-night-deep hover:bg-[#ffb184] sm:ml-2">{initials(visitor.name)}</button>
        <div ref={menu} id="account-menu" popover="auto" className="inset-auto right-3 top-[4.1rem] m-0 w-64 rounded-2xl bg-white p-2 text-ink shadow-lift sm:right-6">
          <p className="truncate border-b border-line px-3 pb-2.5 pt-2 text-[0.95rem] text-muted">Signed in as <span className="font-bold text-ink">{visitor.name}</span></p>
          <Link href="/safarnama" className="mt-1.5 block rounded-lg px-3 py-2.5 font-semibold hover:bg-ice">Your passport</Link>
          <Link href="/places" className="block rounded-lg px-3 py-2.5 font-semibold hover:bg-ice sm:hidden">All places</Link>
          <Link href="/account" className="block rounded-lg px-3 py-2.5 font-semibold hover:bg-ice">Your account</Link>
          <button type="button" className="block w-full rounded-lg px-3 py-2.5 text-left font-semibold hover:bg-ice" onClick={async () => setFailed(!(await signOut()))}>Sign out</button>
          {failed && <p role="alert" className="px-3 pb-2 text-[0.92rem] text-ember">That didn’t work. Please try again.</p>}
        </div>
      </>
    );
  if (!visitor.canSignIn) return null;
  const next = PAGES.test(path) ? "" : `?next=${encodeURIComponent(path)}`;
  return (
    <>
      <Link href={`/signin${next}`} className={`whitespace-nowrap rounded-lg px-2.5 py-2 font-semibold leading-none hover:bg-white/15 max-sm:hidden sm:ml-1 sm:px-3.5`}>Sign in</Link>
      <Link href={`/signup${next}`} className={`ml-1 whitespace-nowrap rounded-lg bg-glow px-3 py-2.5 font-bold leading-none text-night-deep hover:bg-[#ffb184] sm:px-4 ${compact ? "max-sm:hidden" : ""}`}>Sign up</Link>
      {compact && <Link href={`/signup${next}`} aria-label="Sign in or sign up" className="ml-1.5 grid size-9 shrink-0 place-items-center rounded-full bg-glow text-night-deep sm:hidden"><svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4.500 20.500c1-4 4-6 7.500-6s6.500 2 7.500 6" /></svg></Link>}
      <BackAgain />
    </>
  );
}
