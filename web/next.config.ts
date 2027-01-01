import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  // lib/preview.ts reads pictures from public. Publishing copies that whole folder beside the server by itself; if the build had already
  // put a part of it there, the copy would land one folder too deep and every picture on the site would be missing.
  outputFileTracingExcludes: { "/p/**": ["./public/**/*"], "/safarnama/crew/**": ["./public/**/*"], "/safarnama/trip/**": ["./public/**/*"] },
  // Fixed when the site is built, so pages drawn on request agree with the ones built ahead.
  env: { SITE_URL: process.env.SITE_URL ?? "http://localhost:3100", SITE_LIVE: process.env.SITE_LIVE ?? "no" },
  poweredByHeader: false,
  turbopack: { root: path.resolve(".") },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    }, { source: "/:folder(views|photos|truck|passport)/:path+", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] }];
  },
};
export default config;
