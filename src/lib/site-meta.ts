import type { Metadata } from "next";
import type { Snapshot } from "@/data/types";
import { computeIndex, PAGE_VIEW, rankingRows, type IndexConfig } from "@/engine";

export const SITE_NAME = "Priors";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mypriors.com";
export const HOME_TITLE = "Priors · AI model benchmarks, cost and custom rankings";
export const SITE_DESCRIPTION =
  "Priors tracks hundreds of AI benchmarks, model rankings, subscription cost per task, and speed. Weight benchmarks or rank models to build your own index.";
export const BUILDER_DESCRIPTION =
  "Build a custom AI model ranking on Priors. Weight benchmarks, compare subscription cost per task and speed, and share your index.";
export const RANK_DESCRIPTION =
  "Rank AI models head to head, then explore and share your own leaderboard. No sign-in needed. Sign in only to publish a page.";
/** Fixed public routes in `/sitemap.xml` (`/builder` canonicalizes to `/`, so it stays out). */
export const SITEMAP_ROUTES: readonly (readonly [string, number])[] = [
  ["/", 1],
  ["/rank", 0.9],
  ["/explore", 0.8],
  ["/priorsbench", 0.8],
  ["/benchmarks", 0.8],
  ["/models", 0.8],
  ["/subsidies", 0.7],
  ["/3d", 0.7],
  ["/labs", 0.7],
  ["/compare", 0.6],
  ["/tools", 0.5],
  ["/webhooks", 0.5],
  ["/skill", 0.4],
  ["/cli", 0.4],
  ["/benchmarks/methodology", 0.4],
  ["/methods/scoring", 0.4],
  ["/import", 0.3],
  ["/benchmarks/claim", 0.3],
  ["/sitemap", 0.3],
  ["/request", 0.3],
  ["/support", 0.2],
  ["/privacy", 0.2],
];
type Card = { url: string; width: number; height: number; alt: string };
/** A page's own card, drawn by `/og/<key>` (`src/lib/og-pages.ts`). */
export const pageCard = (key: string, alt: string, query = ""): Card => ({
  url: `/og/${key}${query}`,
  width: 1200,
  height: 630,
  alt,
});
/** Today's ranking under the wordmark: the picture for mypriors.com and any link that has no card of its own. */
export const SITE_IMAGE = pageCard(
  "site",
  "Today's top AI models by index score and subscription cost per task, on Priors",
);

/**
 * Everything a link preview needs for one route: title, description, address and a large image.
 * A route's `openGraph` replaces the layout's whole (Next merges metadata one level deep), so every
 * route goes through this instead of setting a bare title.
 */
export function pageMeta({
  title,
  absoluteTitle,
  description = SITE_DESCRIPTION,
  searchDescription = description,
  path,
  share = path,
  image = SITE_IMAGE,
  type = "website",
  data,
}: {
  title: string;
  /** Set when `title` already includes the site name, so the layout template does not append `· Priors`. */ absoluteTitle?: boolean;
  description?: string;
  /** What a search result shows, when it should differ from the link preview. */ searchDescription?: string;
  /** The canonical address. */ path: string;
  /** The address a share should open, when it carries more than the canonical one. */ share?: string;
  image?: Card;
  type?: "website" | "profile";
  /** The same page as JSON in the public API (`/api/v1`), for a reader that would otherwise scrape it. */ data?: string;
}): Metadata {
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description: searchDescription,
    alternates: { canonical: path, ...(data && { types: { "application/json": `${SITE_URL}/api/v1/${data}` } }) },
    openGraph: { siteName: SITE_NAME, type, title, description, url: share, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [{ url: image.url, alt: image.alt }] },
  };
}

/** "Opus 5.5 76.3, GPT-6 Astra 73.5, GPT-6.1 Sol 72.8. 6 benchmarks: Humanity's Last Exam 29%, …" */
export function indexSummary(snapshot: Snapshot, index: IndexConfig): string | undefined {
  try {
    const r = computeIndex(snapshot, { ...index, variants: "all" }, PAGE_VIEW);
    const rows = rankingRows(r.ranked, index);
    if (!rows.length) return undefined;
    const leaders = rows
      .slice(0, 3)
      .map((x) => `${x.model.name} ${x.score.toFixed(1)}`)
      .join(", ");
    const benches = [...r.benchmarks].sort((a, b) => b.share - a.share);
    const mix = benches
      .slice(0, 3)
      .map((b) => `${b.benchmark.shortName ?? b.benchmark.name} ${Math.round(b.share)}%`)
      .join(", ");
    return `${leaders}. ${benches.length} benchmark${benches.length === 1 ? "" : "s"}: ${mix}${benches.length > 3 ? " and more" : ""}.`;
  } catch {
    return undefined;
  }
}

/** One line for a preview: sentences joined, cut at a word. */
export function previewText(parts: (string | undefined)[], max = 200): string {
  const text = parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .map((p) => (/[.!?…]$/.test(p!) ? p : `${p}.`))
    .join(" ");
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
