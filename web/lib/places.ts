// Server only in practice: the whole file of place pages (tools/build_place_pages.py) and their drawn views (tools/build_views.py).
import content from "@/content/places.json";
import views from "@/content/views.json";
import type { Peak } from "@/components/view";

export type Place = {
  slug: string; name: string; kind: string; region: string; pin: { lat: number; lon: number; label: string } | null; road_head: string | null;
  pages: number[]; field_notes: boolean; season: string | null; duration: string | null; difficulty: string | null; height: number | null;
  lead: string; getting_there: string | null; visit: string | null; stay: string | null; tips: string | null;
};
export type Drawn = { words: string; light: string; peaks: Peak[] };
export const places = content.places as Place[];
export const regions = content.regions;
export const findPlace = (slug: string) => places.find((p) => p.slug === slug);
export const viewOf = (slug: string): Drawn | undefined => (views as Record<string, Drawn>)[slug];
export const regionName = (slug: string) => regions.find((r) => r.slug === slug)?.name ?? "";

const km = (a: NonNullable<Place["pin"]>, b: NonNullable<Place["pin"]>) =>
  Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111.2;

/** The closest other places, as the crow flies. Two places that share one map point are the same spot. */
export const nearby = (place: Place, count = 6) => !place.pin ? [] : places
  .filter((p) => p.slug !== place.slug && p.pin && viewOf(p.slug))
  .map((p) => ({ place: p, km: km(place.pin!, p.pin!) }))
  .filter((p) => p.km > 0.5).sort((a, b) => a.km - b.km).slice(0, count);
