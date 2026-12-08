import type { MetadataRoute } from "next";
import { labDirectory } from "@/lib/lab-page";
import { labPath } from "@/lib/lab-path";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { loadSnapshot } from "@/data/load";
import { SITEMAP_ROUTES, SITE_URL } from "@/lib/site-meta";

// Rendered on request: new pages and models show up without a deploy, and the Workers build has no background revalidation.
export const dynamic = "force-dynamic";

/** The fixed routes, every model page, and every published page. Labs and account pages stay out. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const convex = process.env.NEXT_PUBLIC_CONVEX_URL;
  const [snapshot, pages] = await Promise.all([
    loadSnapshot().catch(() => null),
    convex ? new ConvexHttpClient(convex).query(api.profiles.explore, {}).catch(() => []) : Promise.resolve([]),
  ]);
  const data = snapshot ? new Date(snapshot.generatedAt) : undefined;
  return [
    ...SITEMAP_ROUTES.map(([path, priority]) => ({ url: `${SITE_URL}${path}`, lastModified: data, changeFrequency: "daily" as const, priority })),
    ...pages.map((p) => ({ url: `${SITE_URL}/${p.handle}`, lastModified: new Date(p.updatedAt), changeFrequency: "daily" as const, priority: 0.7 })),
    ...(snapshot?.benchmarks ?? []).filter((b) => !b.proxy).map((b) => ({ url: `${SITE_URL}/benchmarks/${encodeURIComponent(b.id)}`, lastModified: data, changeFrequency: "daily" as const, priority: 0.5 })),
    ...(snapshot ? labDirectory(snapshot).labs : []).map((l) => ({ url: `${SITE_URL}${labPath(l.id)}`, lastModified: data, changeFrequency: "daily" as const, priority: 0.5 })),
    ...(snapshot?.models ?? []).map((m) => ({ url: `${SITE_URL}/models/${encodeURIComponent(m.id)}`, lastModified: data, changeFrequency: "daily" as const, priority: 0.5 })),
  ];
}
