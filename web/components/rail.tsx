"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useSaved } from "./saved";
import { SignInLink } from "./ui";

export function Rail() {
  const path = usePathname();
  const { conversations, trips, viewer, canSignIn } = useSaved();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const tab = (href: string, label: string) => {
    const on = path.startsWith(href);
    return (
      <Link href={href} aria-current={on ? "page" : undefined}
        className={`rounded-md px-3 pb-1.5 pt-2.5 font-bold leading-tight ${on ? "bg-white text-sign" : "text-white hover:bg-white/15"}`}>{label}</Link>
    );
  };
  const items = [
    { title: "Your questions", empty: "Questions you ask are kept here.", rows: conversations?.map((c) => ({ href: `/ask/${c.id}`, label: c.title })) },
    { title: "Your trips", empty: "Trips you plan are kept here.", rows: trips?.map((t) => ({ href: `/trips/${t.id}`, label: `${t.preferences.departure} to ${t.preferences.destination}, ${t.preferences.days} ${t.preferences.days === 1 ? "day" : "days"}` })) },
  ];
  return (
    <header className="sticky top-0 z-30 bg-sign text-white lg:flex lg:h-dvh lg:flex-col">
      <div className="flex items-center gap-1 px-3 py-2.5 lg:flex-col lg:items-stretch lg:gap-1.5 lg:p-4 lg:pb-2">
        <Link href="/ask" className="mr-auto flex items-center gap-2.5 lg:mb-5 lg:mr-0">
          <svg viewBox="0 0 40 28" className="h-7" aria-hidden><path d="M1 27 15 4l8 12 5-7 11 18z" fill="#fff" /><path d="m10.500 11.400 4.500-7.400 5.200 7.800-4.200-1.800-2.300 2.700z" fill="#f5c518" /></svg>
          <span className="pt-1 text-xl font-extrabold leading-none max-[420px]:sr-only">North Tours</span>
        </Link>
        <nav aria-label="Main" className="flex gap-1 lg:flex-col">{tab("/ask", "Ask")}{tab("/trips", "Plan a trip")}</nav>
        <button type="button" className="rounded-md px-3 pb-1.5 pt-2.5 font-bold leading-tight hover:bg-white/15 lg:hidden" aria-expanded={open} aria-controls="saved" onClick={() => setOpen(!open)}>Menu</button>
      </div>
      <div id="saved" className={`${open ? "block" : "hidden"} max-h-[70dvh] overflow-y-auto border-t border-white/25 px-4 pb-5 lg:block lg:max-h-none lg:flex-1 lg:border-0`}>
        {items.map(({ title, empty, rows }) => (
          <section key={title} className="mt-5">
            <h2 className="mb-1 text-[0.95rem] font-bold text-white/85">{title}</h2>
            {rows?.length === 0 && <p className="text-[0.95rem] leading-snug text-white/75">{empty}</p>}
            <ul>
              {rows?.map((row) => (
                <li key={row.href}>
                  <Link href={row.href} aria-current={path === row.href ? "page" : undefined} title={row.label}
                    className={`-mx-2 block truncate rounded px-2 pb-1 pt-1.5 text-[0.98rem] hover:bg-white/15 ${path === row.href ? "bg-white/20 font-bold" : ""}`}>{row.label}</Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {(viewer || canSignIn) && (
        <div className={`${open ? "block" : "hidden"} border-t border-white/25 px-4 pb-3 pt-4 lg:block`}>
          {viewer
            ? <Link href="/account" aria-current={path === "/account" ? "page" : undefined} className={`-mx-2 block truncate rounded px-2 pb-1.5 pt-2.5 font-bold leading-tight hover:bg-white/15 ${path === "/account" ? "bg-white/20" : ""}`}>{viewer.name}<span className="block pt-0.5 text-[0.92rem] font-normal text-white/80">Account</span></Link>
            : <><p className="mb-2.5 text-[0.95rem] leading-snug text-white/85">You’re a guest. Sign in to keep these on every device.</p><SignInLink className="block rounded-md border-[1.5px] border-white px-3 pb-1.5 pt-2.5 text-center font-bold leading-tight hover:bg-white hover:text-sign">Sign in</SignInLink></>}
        </div>
      )}
    </header>
  );
}
