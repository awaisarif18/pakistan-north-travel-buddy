"use client";
import { useEffect, useState } from "react";

/** Asks once more before something goes. */
export function Sure({ children, sure, act, className = "" }: { children: React.ReactNode; sure: string; act: () => void; className?: string }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (!asked) return; const timer = setTimeout(() => setAsked(false), 4500); return () => clearTimeout(timer); }, [asked]);
  return <button type="button" className={`rounded-lg py-1.5 font-semibold underline-offset-4 hover:underline ${asked ? "text-ember" : "text-[#5b5548]"} ${className}`} onClick={() => (asked ? act() : setAsked(true))}>{asked ? sure : children}</button>;
}
