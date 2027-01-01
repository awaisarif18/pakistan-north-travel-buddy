// Server only. A passport that its owner has shared: what anyone with the link may know.
import { cache } from "react";
import { badgesOf } from "./badges";
import { tidy } from "./passport";
import { apiRequest } from "./upstream";

export const sharedPassport = cache(async (id: string) => {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return null;
  const response = await apiRequest(`public/${id}`, "guest:public");
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) throw new Error(`API answered ${response.status}`);
  const found = (await response.json()) as { name: string; person: number | null; visits: unknown; claims: unknown }, { visits, claims, person } = tidy(found);
  // The months stay here. Only what follows from them, the badges, goes to the page.
  return { name: found.name, person: person ?? 1, places: Object.keys(visits), badges: badgesOf({ visits, claims }).filter((b) => b.got).map((b) => b.id) };
});
