import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-meta";

export default function robots(): MetadataRoute.Robots {
  // Keep /api/ and /s/ allowed: Googlebot WRS fetches /api/snapshot to hydrate charts, and /s/ redirects shared links.
  // A rule matches every address it starts, so each of these names its page alone: "/admin" would also hide the profile /adminjoe.
  const pages = ["/admin", "/settings", "/sign-in", "/claim"].flatMap((p) => [`${p}$`, `${p}/`, `${p}?`]);
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...pages, "/lab/", "/ingest/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
