import type { Metadata } from "next";
import { StampsBook } from "@/components/stamps-book";
import { myPassport } from "@/lib/my-passport";

export const metadata: Metadata = { title: "Your stamps of the north", description: "A passport of Pakistan’s north with a stamp for every place, cut from its real skyline. Tap the ones you know and write the month on them.", alternates: { canonical: "/safarnama/stamps" } };
export default async function Page() {
  return <StampsBook {...await myPassport()} />;
}
