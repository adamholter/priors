import type { Snapshot } from "@/data/types";
import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { builtFromData } from "@/lib/data-built";
import { SiteFooter } from "@/components/SiteFooter";
import { BenchmarkDirectory } from "@/components/benchmark/BenchmarkDirectory";
import { BenchmarkLinkList } from "@/components/benchmark/BenchmarkLinkList";
import { directoryItems, starIds } from "@/lib/benchmark-page";
import { isPreviewBot, isSearchBot, PreviewPage } from "@/lib/link-preview";
import { defaultQuality } from "@/onboarding/quality";
import { benchmarkCommunity } from "@/lib/benchmark-community";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
const DESCRIPTION =
  "Search hundreds of AI benchmarks tracked on Priors, with live leaderboards, quality scores, and subscription cost-per-task charts.";
export const metadata: Metadata = pageMeta({
  title: "AI benchmarks and LLM leaderboards",
  description: DESCRIPTION,
  path: "/benchmarks",
  image: pageCard("benchmarks", "AI benchmarks on Priors by category"),
});

// Counts can change without a new scrape. Only reuse the snapshot-derived rows.
const directories = new WeakMap<Snapshot, ReturnType<typeof directoryItems>>();

export default async function Page() {
  if (await isPreviewBot())
    return <PreviewPage title="AI benchmarks and LLM leaderboards" description={DESCRIPTION} href="/benchmarks" />;
  const items = await builtFromData("benchmarks", async () => {
    const snapshot = await loadSnapshot();
    // An error is never stored, so the CDN keeps its last good copy.
    if (!snapshot) throw new Error("No benchmark data");
    const community = benchmarkCommunity(starIds(snapshot));
    let rows = directories.get(snapshot);
    if (!rows) {
      rows = directoryItems(snapshot, new Map(defaultQuality(snapshot).map((q) => [q.id, q])), {
        stars: {},
        uses: new Map(),
      });
      directories.set(snapshot, rows);
    }
    const { stars, uses } = await community;
    return rows.map((row) => ({ ...row, stars: stars[row.id] ?? 0, uses: uses.get(row.id) ?? 0 }));
  });
  return (
    <main className="min-h-screen">
      <SiteHeader current="benchmarks" />
      {/* The directory adds rows as a visitor scrolls, and a search engine does not scroll: it saw 60 of them and never found most benchmarks. */}
      {(await isSearchBot()) ? <BenchmarkLinkList items={items} /> : <BenchmarkDirectory items={items} />}
      <SiteFooter />
    </main>
  );
}
