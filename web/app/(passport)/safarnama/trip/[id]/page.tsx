import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TripMaker } from "@/components/trip-maker";
import { TripView } from "@/components/trip-view";
import { myPassport } from "@/lib/my-passport";
import { pageOf } from "@/lib/page-server";
import { byLine, inviteTo, knownPlace } from "@/lib/trip-page";

type Props = { params: Promise<{ id: string }> };
/** A page whose places the map knows. One that has left the map is not shown. */
const find = async (id: string) => { const page = await pageOf(id), items = page?.items.filter((i) => knownPlace(i.place)); return page && items?.length ? { ...page, items } : null; };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params, page = await find(id).catch(() => null), robots = { index: false, follow: false };
  if (!page) return { robots };
  if (page.owner && page.id === id) return { title: page.title, robots };
  const description = [byLine(page), inviteTo(page).slice(page.title.length + 2)].filter(Boolean).join(": "), mark = page.items.map((i) => i.id.slice(0, 4)).join(""), images = [{ url: `/safarnama/trip/${id}/card.jpg?v=${mark}`, width: 1200, height: 630, alt: page.title }];
  return { title: page.title, description, robots, openGraph: { title: page.title, description, images, siteName: "North Tours" }, twitter: { card: "summary_large_image", images } };
}
export default async function Page({ params }: Props) {
  const { id } = await params, page = await find(id);
  if (!page) notFound();
  return page.owner && page.id === id ? <TripMaker key={id} saved={page} {...await myPassport()} /> : <TripView page={page} address={id} />;
}
