import { TripScreen } from "@/components/trip-screen";
import { load } from "@/lib/api";
import type { Trip } from "@/lib/types";

export const metadata = { title: "Trip" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TripScreen trip={await load<Trip>(`trips/${encodeURIComponent((await params).id)}`)} />;
}
