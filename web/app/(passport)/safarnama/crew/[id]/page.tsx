import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { nastaliq } from "@/app/fonts/nastaliq";
import { CrewPage } from "@/components/crew-page";
import { friends, invitation, tripOf } from "@/lib/crew";
import { crewOf } from "@/lib/crew-server";
import { myPassport } from "@/lib/my-passport";
import { spotOf } from "@/lib/passport";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params, crew = await crewOf(id).catch(() => null), spot = crew && spotOf(crew.place);
  if (!crew || !spot) return { robots: { index: false } };
  const title = `${crew.name}: ${tripOf(spot, crew.when)}`, description = `${friends(crew.seats.length)}. ${invitation(crew)}`, mark = `${crew.seats.map((s) => `${s.seat}${s.person}${s.face ?? ""}`).join("-")}-${crew.night ? 1 : 0}${crew.place}`;
  const images = [{ url: `/safarnama/crew/${id}/card.jpg?v=${encodeURIComponent(mark)}`, width: 1200, height: 630, alt: title }];
  return { title, description, robots: { index: false, follow: false }, openGraph: { title, description, images, siteName: "North Tours" }, twitter: { card: "summary_large_image", images } };
}
export default async function Page({ params }: Props) {
  const [crew, { mine, name, canSignIn }] = await Promise.all([crewOf((await params).id), myPassport()]);
  if (!crew || !spotOf(crew.place)) notFound();
  return <CrewPage key={crew.id} first={crew} name={name} person={mine?.person ?? 1} member={mine !== null} canSignIn={canSignIn} urdu={nastaliq.className} font={nastaliq.style.fontFamily} />;
}
