"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { pakkaYears } from "@/lib/passport";

/** My map, my truck card, my list for the year. */
export function PassportTabs() {
  const path = usePathname(), [year, setYear] = useState(() => pakkaYears().at(-1)!);
  useEffect(() => setYear(pakkaYears().at(-1)!), []);
  return (
    <nav aria-label="Passport" className="mt-2 flex justify-center gap-1.5 px-3 pb-1 pt-3 sm:gap-2">
      {[["/safarnama", "My map"], ["/safarnama/card", "Truck card"], [`/safarnama/${year}`, `${year} list`]].map(([href, label]) => <Link key={label} href={href!} aria-current={path === href ? "page" : undefined} className="chip whitespace-nowrap px-2.5 max-[374px]:text-[0.95rem] min-[375px]:px-3.5 sm:px-5" suppressHydrationWarning>{label}</Link>)}
    </nav>
  );
}
