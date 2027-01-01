import type { Metadata } from "next";
import { Safarnama } from "@/components/safarnama";
import { myPassport } from "@/lib/my-passport";

export const metadata: Metadata = { title: "Paint the north: your passport of Pakistan’s mountains", description: "Tick the places you’ve been in Pakistan’s north and watch the map get painted in truck-art colours. Free, and made to share.", alternates: { canonical: "/safarnama" } };
export default async function Page() {
  return <Safarnama {...await myPassport()} />;
}
