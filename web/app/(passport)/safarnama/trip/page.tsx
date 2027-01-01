import type { Metadata } from "next";
import { TripMaker } from "@/components/trip-maker";
import { callApi } from "@/lib/api";
import { myPassport } from "@/lib/my-passport";
import type { TripPageItem } from "@/lib/trip-page";

export const metadata: Metadata = { title: "Three photos, one trip", description: "Put three photos of your trip north on a passport page, each with its place’s own stamp. Free, and made to share.", alternates: { canonical: "/safarnama/trip" } };
export default async function Page() {
  const mine = await myPassport(), pages = mine.mine ? await callApi("pages").then(async (r) => (r.ok ? ((await r.json()) as { pages: TripPageItem[] }).pages : [])) : [];
  return <TripMaker {...mine} pages={pages} />;
}
