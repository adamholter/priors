import type { MetadataRoute } from "next";
import { labDirectory } from "@/lib/lab-page";
import { labPath } from "@/lib/lab-path";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { loadHistoryArchive, loadSnapshot } from "@/data/load";
import { primaryBenchmark } from "@/lib/benchmark-seo";
import { changeDates } from "@/lib/sitemap-dates";
import { SITEMAP_ROUTES, SITE_URL } from "@/lib/site-meta";
import { TOPICS, topicPath } from "./docs/topics";

// Rendered on request: new pages and models show up without a deploy, and the Workers build has no background revalidation.
export const dynamic = "force-dynamic";

/** Pages that say something about the code, not the data: they carry no date, because a new score does not change them. */
const UNDATED = new Set([
  "/docs",
  "/import",
  "/sitemap",
  "/request",
  "/privacy",
  "/support",
  "/benchmarks/methodology",
  "/benchmarks/claim",
  "/methods/scoring",
]);

/** The fixed routes, every model, benchmark and lab, and every published page, each with the day it last gained something. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const convex = process.env.NEXT_PUBLIC_CONVEX_URL;
  const [snapshot, archive, pages] = await Promise.all([
    loadSnapshot().catch(() => null),
    loadHistoryArchive().catch(() => null),
    convex ? new ConvexHttpClient(convex).query(api.profiles.explore, {}).catch(() => []) : Promise.resolve([]),
  ]);
  const dates = snapshot ? changeDates(snapshot, archive) : undefined;
  // A name with no test result (a typo in someone's usage log once made a "GPT-9.9 Sol") may be dropped tomorrow, and then Google holds a dead address.
  const tests = new Set(snapshot?.benchmarks.filter((b) => !b.proxy).map((b) => b.id)),
    modelOf = new Map(snapshot?.variants.map((v) => [v.id, v.modelId])),
    tested = new Set(
      snapshot?.observations
        .filter((o) => tests.has(o.benchmarkId))
        .map((o) => modelOf.get(o.variantId) ?? modelOf.get(o.variantId.split("~")[0]) ?? o.variantId.split("@")[0]),
    );
  const labDay = (id: string) =>
    (snapshot?.models ?? [])
      .filter((m) => m.labId === id)
      .map((m) => dates?.models.get(m.id) ?? "")
      .sort()
      .at(-1) || undefined;
  return [
    ...SITEMAP_ROUTES.map(([path, priority]) => ({
      url: `${SITE_URL}${path}`,
      lastModified: UNDATED.has(path) ? undefined : dates?.latest,
      changeFrequency: "daily" as const,
      priority,
    })),
    ...TOPICS.map((t) => ({ url: `${SITE_URL}${topicPath(t.id)}`, changeFrequency: "weekly" as const, priority: 0.5 })),
    ...pages.map((p) => ({
      url: `${SITE_URL}/${p.handle}`,
      lastModified: new Date(p.updatedAt),
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...(snapshot?.benchmarks ?? [])
      .filter((b, _, all) => !b.proxy && primaryBenchmark(all, b) === b)
      .map((b) => ({
        url: `${SITE_URL}/benchmarks/${encodeURIComponent(b.id)}`,
        lastModified: dates?.benchmarks.get(b.id),
        changeFrequency: "daily" as const,
        priority: 0.7,
      })),
    ...(snapshot ? labDirectory(snapshot).labs : []).map((l) => ({
      url: `${SITE_URL}${labPath(l.id)}`,
      lastModified: labDay(l.id),
      changeFrequency: "daily" as const,
      priority: 0.5,
    })),
    ...(snapshot?.models ?? [])
      .filter((m) => tested.has(m.id))
      .map((m) => ({
        url: `${SITE_URL}/models/${encodeURIComponent(m.id)}`,
        lastModified: dates?.models.get(m.id),
        changeFrequency: "daily" as const,
        priority: 0.5,
      })),
  ];
}
