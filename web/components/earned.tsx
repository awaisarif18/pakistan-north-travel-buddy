"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { badgesOf, type Badge } from "@/lib/badges";
import { badgeOf } from "@/lib/north-map";
import { usePassportNow } from "@/lib/passport-store";

const STAY = 5200;
/** A small strip when a badge has just been earned, on any page of the passport. Several at once take turns. */
export function Earned() {
  const { ready, passport } = usePassportNow(), known = useRef<Set<string> | null>(null), [queue, setQueue] = useState<Badge[]>([]), now = queue[0];
  useEffect(() => {
    if (!ready) return;
    const got = badgesOf(passport).filter((b) => b.got);
    if (known.current) { const fresh = got.filter((b) => !known.current!.has(b.id) && b.id !== "first"); if (fresh.length) setQueue((was) => [...was, ...fresh]); } // The first one comes with the first tick, which shows enough by itself.
    known.current = new Set([...(known.current ?? []), ...got.map((b) => b.id)]);
  }, [ready, passport]);
  useEffect(() => {
    if (!now) return;
    const timer = setTimeout(() => setQueue((was) => was.slice(1)), STAY);
    return () => clearTimeout(timer);
  }, [now]);
  if (!now) return null;
  return (
    <div key={now.id} ref={(el) => { try { el?.showPopover(); } catch { /* An older browser shows it in its place. */ } }} popover="manual" role="status" className="earned">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={badgeOf(now.id)} alt="" className="badge-spin -my-3 size-20 shrink-0" />
      <p className="min-w-0 flex-1 leading-tight"><span className="label block text-[0.76rem] text-[#ffd21f]">New badge</span><span className="block truncate text-[1.1rem] font-extrabold">{now.name}</span></p>
      <Link href={`/safarnama/badges?open=${now.id}`} className="solid-button min-h-10 shrink-0 rounded-full px-4" onClick={() => setQueue((was) => was.slice(1))}>See it</Link>
    </div>
  );
}
