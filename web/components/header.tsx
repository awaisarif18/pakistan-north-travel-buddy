"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Mark({ className = "h-7" }: { className?: string }) {
  return <svg viewBox="0 0 44 28" className={className} aria-hidden><path d="M1 27 13 9l6 6L28 2l15 25z" fill="#fff" /><path d="M28 2 21.500 11.400 26 13.500l1.600 7L32 15l4 3.300z" fill="#f39a64" /></svg>;
}

export function Header({ children }: { children?: React.ReactNode }) {
  const path = usePathname();
  const tab = (href: string, label: string, short = label, wideOnly = false) => {
    const on = path.startsWith(href);
    return <Link href={href} aria-current={on ? "page" : undefined} className={`${wideOnly ? "max-sm:hidden" : ""} whitespace-nowrap rounded-lg px-2 py-2 max-[374px]:px-1.5 max-[374px]:text-[0.92rem] font-semibold leading-none hover:bg-white/15 sm:px-3.5 ${on ? "underline decoration-glow decoration-[3px] underline-offset-[0.45em]" : ""}`}>{short === label ? label : <><span className="max-sm:hidden">{label}</span><span className="sm:hidden">{short}</span></>}</Link>;
  };
  return (
    <header className="site-header">
      <div className="mx-auto flex h-16 max-w-[90rem] items-center gap-0.5 px-3 max-[374px]:px-2 sm:gap-1 sm:px-6">
        <Link href="/" className="mr-auto flex items-center gap-2.5 shrink-0 rounded-lg py-2 pr-1" aria-label="North Tours, home">
          <Mark /><span className="display text-[1.15rem] max-[860px]:sr-only">North Tours</span>
        </Link>
        <nav aria-label="Main" className="flex sm:gap-1">{tab("/ask", "Ask")}{tab("/trips", "Plan a trip", "Trips")}{tab("/places", "Places", "Places", true)}{tab("/safarnama", "Passport")}</nav>
        {children}
      </div>
    </header>
  );
}
