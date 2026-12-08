import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-meta";

export default function robots(): MetadataRoute.Robots {
  // Keep /api/ and /s/ allowed: Googlebot WRS fetches /api/snapshot to hydrate charts, and /s/ redirects shared links.
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/settings", "/sign-in", "/claim", "/lab/", "/ingest/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
