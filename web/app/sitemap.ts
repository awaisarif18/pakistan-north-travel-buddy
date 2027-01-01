import type { MetadataRoute } from "next";

const site = process.env.SITE_URL ?? "http://localhost:3100";
/** Only the pages meant for search. The place pages are rewritten from the guide by a model, and hundreds of those could count
 *  against the whole domain, so they say "noindex" and are left out here (owner's choice, December 2026). */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/ask", "/trips", "/safarnama"].map((path) => ({ url: `${site}${path}` }));
}
