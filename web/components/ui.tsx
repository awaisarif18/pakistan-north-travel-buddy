"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { commas } from "@/lib/text";

export function Arrow({ className = "size-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" aria-hidden><path d="M4 12h14M12.5 5.5 19 12l-6.5 6.5" /></svg>;
}

/** A kilometre stone: white, rounded top, yellow cap. */
export function Stone({ children, small = false }: { children: React.ReactNode; small?: boolean }) {
  return (
    <span className={`relative grid shrink-0 place-items-end overflow-hidden rounded-t-full rounded-b-md border-2 border-ink bg-white text-center font-extrabold leading-none before:absolute before:inset-x-0 before:top-0 before:bg-stone ${small ? "h-10 w-8 pb-1 text-base before:h-3.5" : "h-14 w-11 pb-1.5 text-xl before:h-5"}`}>
      <span className="w-full">{children}</span>
    </span>
  );
}

/** Two clicks to delete, so nothing disappears by accident. */
export function DeleteButton({ onDelete, label, className = "quiet-button" }: { onDelete: () => void; label: string; className?: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const timer = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(timer);
  }, [sure]);
  return (
    <button type="button" className={className} aria-label={sure ? `Confirm: ${label}` : label} onClick={() => (sure ? onDelete() : setSure(true))}>
      {sure ? <span className="font-bold text-route">Delete for good?</span> : "Delete"}
    </button>
  );
}

export function Working({ label }: { label: string }) {
  return (
    <div role="status" className="max-w-md py-2">
      <p className="mb-2 font-semibold">{commas(label)}</p>
      <div className="road-line" />
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "error"; children: React.ReactNode }) {
  const look = { info: "border-sign bg-sign-soft", warning: "border-stone bg-stone-soft", error: "border-route bg-[#fbe9e7]" }[tone];
  return <div role={tone === "error" ? "alert" : undefined} className={`rounded-md border-l-[6px] px-4 pb-2.5 pt-3 text-[0.98rem] leading-snug ${look}`}>{children}</div>;
}

export function SignInLink({ children, className }: { children: React.ReactNode; className?: string }) {
  const path = usePathname();
  return <Link className={className} href={path.startsWith("/signin") ? "/signin" : `/signin?next=${encodeURIComponent(path)}`}>{children}</Link>;
}

const query = "(min-width: 1180px)";
/** Whether the map has its own column. Null while the server renders, so only one map is ever created. */
export function useWide(): boolean | null {
  return useSyncExternalStore(
    (changed) => { const m = matchMedia(query); m.addEventListener("change", changed); return () => m.removeEventListener("change", changed); },
    () => matchMedia(query).matches,
    () => null,
  );
}
