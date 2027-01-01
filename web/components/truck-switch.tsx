"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const Two = ({ label, ways }: { label: string; ways: [href: string, words: string, on: boolean][] }) => <nav aria-label={label} className="truck-switch">{ways.map(([href, words, on]) => <Link key={href} href={href} aria-current={on ? "page" : undefined}>{words}</Link>)}</nav>;

/** A card for one, or a truck for friends. */
export function TruckSwitch() {
  const crew = usePathname().startsWith("/safarnama/crew");
  return <Two label="Kind of truck" ways={[["/safarnama/card", "Just me", !crew], ["/safarnama/crew", "With friends", crew]]} />;
}

/** The pages of the booklet: its stamps, or trips with photos. */
export function BookSwitch() {
  const trip = usePathname().startsWith("/safarnama/trip");
  return <Two label="Kind of page" ways={[["/safarnama/stamps", "Stamps", !trip], ["/safarnama/trip", "Trip pages", trip]]} />;
}
