import type { MetadataRoute } from "next";
import { places } from "@/lib/places";

const site = process.env.SITE_URL ?? "http://localhost:3100";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/places", "/privacy", "/photos", ...places.map((p) => `/places/${p.slug}`)].map((path) => ({ url: `${site}${path}` }));
}
