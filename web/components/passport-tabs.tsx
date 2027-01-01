"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { pakkaYears } from "@/lib/passport";

/** The five parts of a passport. */
export function PassportTabs() {
  const path = usePathname(), [year, setYear] = useState(() => pakkaYears().at(-1)!);
  useEffect(() => setYear(pakkaYears().at(-1)!), []);
  return (
    <nav aria-label="Passport" className="passport-tabs">
      {[["/safarnama", "Map"], ["/safarnama/stamps", "Stamps"], ["/safarnama/badges", "Badges"], ["/safarnama/card", "Truck"], [`/safarnama/${year}`, String(year)]].map(([href, label]) => <Link key={href} href={href!} aria-label={label === "Truck" ? "Truck card" : label === String(year) ? `${year} list` : undefined} aria-current={path === href || (label === "Truck" && path.startsWith("/safarnama/crew")) || (label === "Stamps" && path.startsWith("/safarnama/trip")) ? "page" : undefined} suppressHydrationWarning>{label}</Link>)}
    </nav>
  );
}
