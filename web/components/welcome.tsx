"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ALLOWANCE } from "@/lib/allowance";
import { hasUsed } from "@/lib/handoff";
import { SignIn } from "./sign-in";

const KEY = "north-welcome", REST = 30 * 864e5;
const WHERE = /^\/(?:$|ask$|trips$|places)/; // Where someone starts. Never over an answer, a trip or the sign-in pages.

/** Invites a guest to join, once they have had an answer or a trip and come back to a starting page. Closing it keeps it away for a month, and nothing is blocked meanwhile. */
export function Welcome() {
  const path = usePathname(), [open, setOpen] = useState(false);
  const here = WHERE.test(path);
  useEffect(() => {
    if (!here || !hasUsed()) return setOpen(false);
    let closed = 0;
    try { closed = Number(localStorage.getItem(KEY) ?? 0); } catch { return; } // It could never be closed for good, so don't start.
    if (Date.now() - closed < REST) return;
    const timer = setTimeout(() => setOpen(true), 1800);
    return () => clearTimeout(timer);
  }, [here]);
  const close = () => { setOpen(false); try { localStorage.setItem(KEY, String(Date.now())); } catch { /* It returns on the next visit. */ } };
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);
  if (!open || !here) return null;
  return (
    <aside aria-label="Create an account" className="arrive fixed inset-x-3 bottom-3 z-40 overflow-hidden rounded-3xl bg-white text-ink shadow-[0_24px_70px_-12px_rgb(12_26_51/0.6)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[24rem]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/photos/fairy-meadows-small.webp" alt="" width={560} height={248} className="h-28 w-full object-cover sm:h-36" />
      <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-night-deep/70 text-white hover:bg-night-deep"><svg viewBox="0 0 24 24" className="size-4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden><path d="M5 5l14 14M19 5 5 19" /></svg></button>
      <div className="p-5 pt-4 sm:p-6 sm:pt-5">
        <h2 className="display text-[1.45rem]">Take the north with you</h2>
        <p className="mt-2 leading-snug">Join free to keep your questions and trips on every device, and ask {ALLOWANCE.member.questions} questions a day instead of {ALLOWANCE.guest.questions}.</p>
        <div className="mt-4"><SignIn next={path} label="Sign up with Google" wide /></div>
        <button type="button" onClick={close} className="mt-2 w-full rounded-lg py-2 font-semibold text-muted hover:text-ink">Continue as a guest</button>
      </div>
    </aside>
  );
}
