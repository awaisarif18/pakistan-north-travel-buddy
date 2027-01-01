import type { Metadata } from "next";
import { nastaliq } from "@/app/fonts/nastaliq";
import { CrewStart } from "@/components/crew-start";
import { callApi } from "@/lib/api";
import type { CrewItem } from "@/lib/crew";
import { myPassport } from "@/lib/my-passport";

export const metadata: Metadata = { title: "Six friends, one truck", description: "Name your trip north, send the link, and every friend takes a window on a painted truck. Free, and made to share.", alternates: { canonical: "/safarnama/crew" } };
export default async function Page() {
  const mine = await myPassport(), crews = mine.mine ? await callApi("crews").then(async (r) => (r.ok ? ((await r.json()) as { crews: CrewItem[] }).crews : [])) : [];
  return <CrewStart {...mine} crews={crews} urdu={nastaliq.className} />;
}
