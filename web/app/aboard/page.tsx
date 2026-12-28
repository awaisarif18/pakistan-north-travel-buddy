import { redirect } from "next/navigation";
import { nastaliq } from "@/app/fonts/nastaliq";
import { Aboard } from "@/components/aboard";
import { getViewer } from "@/lib/auth";
import { paintings } from "@/lib/paintings";
import { safeNext } from "@/lib/routes";

export const metadata = { title: "Welcome", robots: { index: false } };

/** Once, right after joining: the new name on the truck, which then drives off to where they were. */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next), viewer = await getViewer();
  if (!viewer) redirect(next);
  return <Aboard name={viewer.name} next={next} paintings={paintings} urdu={nastaliq.className} />;
}
