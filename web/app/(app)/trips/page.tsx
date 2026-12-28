import { TripForm } from "@/components/trip-form";
import { load } from "@/lib/api";
import type { Config } from "@/lib/types";

export const metadata = { title: "Plan a trip" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  return <TripForm key={JSON.stringify(query)} config={await load<Config>("config")} query={query} />;
}
