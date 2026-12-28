// Finds the page and picture of a place by any name the guide uses for it. Small enough for the browser.
import names from "@/content/names.json";
import views from "@/content/views.json";
import type { Peak } from "@/components/view";

export function lookUp(name: string | undefined | null) {
  const slug = (names as Record<string, string>)[(name ?? "").trim().toLowerCase()];
  if (!slug) return null;
  const drawn = (views as Record<string, { words: string; light: string; peaks: Peak[] }>)[slug] ?? null;
  return { slug, drawn };
}
