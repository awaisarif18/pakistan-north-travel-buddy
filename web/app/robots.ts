import type { MetadataRoute } from "next";

const site = process.env.SITE_URL ?? "http://localhost:3100";
export default function robots(): MetadataRoute.Robots {
  // Before launch pages say "noindex" themselves (app/layout.tsx), which crawlers can only read if they may visit.
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/ask/", "/trips/", "/account", "/numbers", "/signin", "/signup", "/forgot", "/reset", "/welcome", "/aboard"] }, sitemap: `${site}/sitemap.xml` };
}
