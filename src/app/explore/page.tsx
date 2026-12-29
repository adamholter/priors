import type { Metadata } from "next";
import Link from "next/link";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import { loadSnapshot } from "@/data/load";
import { SiteFooter } from "@/components/SiteFooter";
import { builtFromData, RANKED_SECONDS, reshare } from "@/lib/data-built";
import {
  buildCards,
  featuredCards,
  rankedMixes,
  rankMixes,
  takeRankedMixes,
  type PublishedPage,
  type RankedMixes,
} from "@/lib/explore-cards";
import { EXPLORE_LIMIT } from "@/lib/explore-find";
import { FeaturedMixCard } from "@/components/explore/ExploreCard";
import { PublishedGrid } from "@/components/explore/PublishedGrid";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "Explore AI model rankings",
  description:
    "Browse custom AI model rankings and benchmark mixes people have built and published on Priors. Compare any index with yours or remix it.",
  path: "/explore",
  image: pageCard("explore", "AI model rankings to explore on Priors"),
});

/** A failed read fails the page, so the CDN keeps serving its last good copy (an hour at most) instead of storing an empty one. */
async function publishedPages(): Promise<PublishedPage[]> {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  return url ? new ConvexHttpClient(url).query(api.profiles.explore, {}) : [];
}

/** The slow part, 160 rankings and more: one server does it for all of them each time data is published, while the cards are made again every minute. */
async function rank(): Promise<RankedMixes> {
  const [snapshot, pages] = await Promise.all([loadSnapshot(), publishedPages()]);
  if (!snapshot) throw new Error("No benchmark data to rank the published pages with");
  await rankMixes(snapshot, pages);
  return rankedMixes(snapshot);
}

async function build(ranked: Promise<RankedMixes | null>) {
  const [snapshot, pages, done] = await Promise.all([loadSnapshot(), publishedPages(), ranked]);
  if (!snapshot) throw new Error("No benchmark data to rank the published pages with");
  takeRankedMixes(snapshot, done);
  await rankMixes(snapshot, pages);
  return {
    featured: featuredCards(snapshot),
    cards: buildCards(snapshot, pages),
    count: pages.length,
    /** What a newer change by the visitor is checked against. */ builtAt: Date.now(),
  };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function Explore({ searchParams }: PageProps<"/explore">) {
  const sp = await searchParams;
  // `v` is a visitor who just changed their own page (src/lib/publish-mark.ts): built now, not shared.
  // The rankings are asked for beside the cards, not inside them: one stored value cannot read another.
  const ranked = builtFromData("explore-rankings", rank, RANKED_SECONDS).catch(() => null),
    make = () => build(ranked);
  const {
    featured,
    cards: stored,
    count,
    builtAt: renderedAt,
  } = await (one(sp.v) ? make() : builtFromData("explore", make));
  const cards = reshare(stored, ["mix", "podium"]);

  return (
    <main className="min-h-dvh">
      <SiteHeader current="explore" />
      <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="text-[36px] leading-tight">Explore</h1>
            <p className="text-ink-2 text-[14px] mt-1">
              Rankings people have built and published. Open one to see the full page and every chart, or start from it
              and make it yours.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/rank" className="btn">
              Rank models · 1 min
            </Link>
            <Link href="/compare?a=me" className="btn-quiet">
              Compare
            </Link>
            <Link href="/builder" className="btn-quiet">
              Publish yours
            </Link>
          </div>
        </div>
        {featured.length > 0 && (
          <section className="mb-10" aria-labelledby="featured-mixes">
            <h2 id="featured-mixes" className="text-[22px] mb-3">
              Featured
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((c) => (
                <FeaturedMixCard key={c.name} c={c} />
              ))}
            </ul>
          </section>
        )}
        <PublishedGrid
          cards={cards}
          renderedAt={renderedAt}
          capped={count >= EXPLORE_LIMIT}
          initial={{ q: one(sp.q), sort: one(sp.sort), all: one(sp.all) }}
        />
      </div>
      <SiteFooter />
    </main>
  );
}
