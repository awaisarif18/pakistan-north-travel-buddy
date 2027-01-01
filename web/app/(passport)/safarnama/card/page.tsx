import type { Metadata } from "next";
import { nastaliq } from "@/app/fonts/nastaliq";
import { CardMaker } from "@/components/card-maker";
import { myPassport } from "@/lib/my-passport";

export const metadata: Metadata = { title: "Put yourself on a painted truck", description: "Your photo and your name on the back of a Pakistani truck, ready for your story. Free, and your photo never leaves your phone.", alternates: { canonical: "/safarnama/card" } };
export default async function Page() {
  return <CardMaker {...await myPassport()} urdu={nastaliq.style.fontFamily} />;
}
