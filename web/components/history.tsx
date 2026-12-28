"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSaved } from "./saved";
import { SignInLink } from "./ui";

/** Everything a person has saved, in a drawer, with their account at the foot. */
export function History() {
  const path = usePathname(), drawer = useRef<HTMLDialogElement>(null);
  const { conversations, trips, viewer, canSignIn } = useSaved();
  useEffect(() => drawer.current?.close(), [path]);
  const lists = [
    { title: "Questions", empty: "Questions you ask are kept here.", start: { href: "/ask", label: "Ask a new question" }, rows: conversations?.map((c) => ({ href: `/ask/${c.id}`, label: c.title })) },
    { title: "Trips", empty: "Trips you plan are kept here.", start: { href: "/trips", label: "Plan a new trip" }, rows: trips?.map((t) => ({ href: `/trips/${t.id}`, label: `${t.preferences.departure} to ${t.preferences.destination}, ${t.preferences.days} ${t.preferences.days === 1 ? "day" : "days"}` })) },
  ];
  return (
    <>
      <button type="button" className="ml-1 rounded-lg border-[1.5px] border-white/60 px-3 py-2 font-semibold leading-none hover:border-white hover:bg-white/15 sm:ml-3" onClick={() => drawer.current?.showModal()}>Saved</button>
      <dialog ref={drawer} aria-label="Saved" onClick={(e) => e.target === drawer.current && drawer.current?.close()}
        className="m-0 ml-auto h-dvh max-h-none w-[min(25rem,92vw)] max-w-none bg-sheet text-ink shadow-lift backdrop:bg-night-deep/55 open:flex open:flex-col starting:open:translate-x-8 starting:open:opacity-0 transition-[translate,opacity] duration-300 motion-reduce:transition-none">
        <div className="flex items-center justify-between px-6 pb-2 pt-5">
          <h2 className="display text-2xl">Saved</h2>
          <button type="button" className="-mr-2 rounded-lg px-3 py-2 font-semibold hover:bg-ice" onClick={() => drawer.current?.close()}>Close</button>
        </div>
        <div className="flex-1 space-y-8 overflow-y-auto px-6 pb-6 pt-3">
          {lists.map(({ title, empty, start, rows }) => (
            <section key={title}>
              <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2"><h3 className="text-lg font-bold">{title}</h3><Link href={start.href} className="link text-[0.95rem]">{start.label}</Link></div>
              {rows?.length === 0 && <p className="pt-3 text-muted">{empty}</p>}
              <ul className="pt-1.5">
                {rows?.map((row) => <li key={row.href}><Link href={row.href} aria-current={path === row.href ? "page" : undefined} title={row.label} className={`-mx-3 block truncate rounded-lg px-3 py-2 hover:bg-ice ${path === row.href ? "bg-ice font-bold" : ""}`}>{row.label}</Link></li>)}
              </ul>
            </section>
          ))}
        </div>
        {(viewer || canSignIn) && (
          <div className="bg-ice px-6 py-5">
            {viewer
              ? <Link href="/account" className="flex items-center justify-between gap-4 font-bold"><span className="truncate">{viewer.name}</span><span className="link shrink-0 text-[0.95rem]">Account</span></Link>
              : <><p className="mb-3">You’re a guest. Sign in to keep these on every device and ask more each hour.</p><SignInLink className="solid-button w-full">Sign in with Google</SignInLink></>}
          </div>
        )}
      </dialog>
    </>
  );
}
