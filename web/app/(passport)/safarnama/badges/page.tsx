import type { Metadata } from "next";
import { Badges } from "@/components/badges";
import { myPassport } from "@/lib/my-passport";

export const metadata: Metadata = { title: "Your badges of the north", description: "Jheel Collector, Bas 5 Minute Aur, Three Giants: badges for the places you’ve been in Pakistan’s north. Free, and made to share.", alternates: { canonical: "/safarnama/badges" } };
export default async function Page() {
  return <Badges {...await myPassport()} />;
}
