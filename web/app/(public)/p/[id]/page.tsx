import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedPassport } from "@/components/shared-passport";
import { myPassport } from "@/lib/my-passport";
import { spots } from "@/lib/passport";
import { sharedPassport } from "@/lib/shared";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params, it = await sharedPassport(id).catch(() => null);
  if (!it) return { robots: { index: false } };
  const title = `${it.name}’s passport of the north`, description = `${it.places.length} of ${spots.length} places painted. How many do you share?`;
  const images = [{ url: `/p/${id}/card.jpg?v=${it.places.length}-${it.person}-${encodeURIComponent(it.name)}`, width: 1200, height: 630, alt: title }]; // A new address when it changes: chat apps keep what they saw.
  return { title, description, robots: { index: false, follow: false }, openGraph: { title, description, images, type: "profile", siteName: "North Tours" }, twitter: { card: "summary_large_image", images } };
}
export default async function Page({ params }: Props) {
  const { id } = await params, [it, { mine, name, canSignIn }] = await Promise.all([sharedPassport(id), myPassport().catch(() => ({ mine: null, name: null, canSignIn: false }))]);
  if (!it) notFound();
  return <SharedPassport id={id} name={it.name} person={it.person} places={it.places} badges={it.badges} mine={mine} viewer={name} canSignIn={canSignIn} />;
}
