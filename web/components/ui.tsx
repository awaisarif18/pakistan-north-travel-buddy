"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { commas } from "@/lib/text";

export function Arrow({ className = "size-5" }: { className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 12h14M12.5 5.5 19 12l-6.5 6.5" /></svg>;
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
      {sure ? <span className="font-bold text-ember">Delete for good?</span> : "Delete"}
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
  const look = { info: "bg-ice", warning: "bg-glow-soft", error: "bg-[#fbe3de] text-[#7a2410]" }[tone];
  return <div role={tone === "error" ? "alert" : undefined} className={`rounded-xl px-4 py-3 text-[0.98rem] leading-snug ${look}`}>{children}</div>;
}

export function SignInLink({ children, className }: { children: React.ReactNode; className?: string }) {
  const path = usePathname();
  return <Link className={className} href={/^\/(?:sign(?:in|up)|forgot|reset)/.test(path) ? "/signup" : `/signup?next=${encodeURIComponent(path)}`}>{children}</Link>;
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
