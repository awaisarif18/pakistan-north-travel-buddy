import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Pakka } from "@/components/pakka";
import { myPassport } from "@/lib/my-passport";
import { isSeason } from "@/lib/passport";

type Props = { params: Promise<{ year: string }> };
/** From the first list, 2027, to next year's. */
const yearOf = (text: string) => { const year = /^20\d\d$/.test(text) ? Number(text) : 0; return year >= 2027 && year <= new Date().getFullYear() + 1 ? year : null; };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const year = yearOf((await params).year);
  return year ? { title: `${year} mein pakka: five places I’m really going to`, description: `Pick the five places in Pakistan’s north you’ll really go to in ${year}, and share your list.`, alternates: { canonical: `/safarnama/${year}` } } : {};
}
export default async function Page({ params }: Props) {
  const year = yearOf((await params).year);
  if (!year) notFound();
  const { mine, name, canSignIn } = await myPassport();
  return <Pakka year={year} mine={mine} name={name} canSignIn={canSignIn} january={isSeason(year)} />;
}
