"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** A card for one, or a truck for friends. */
export function TruckSwitch() {
  const path = usePathname(), crew = path.startsWith("/safarnama/crew");
  return <nav aria-label="Kind of truck" className="truck-switch">{([["/safarnama/card", "Just me", !crew], ["/safarnama/crew", "With friends", crew]] as const).map(([href, label, on]) => <Link key={href} href={href} aria-current={on ? "page" : undefined}>{label}</Link>)}</nav>;
}
