import type { Snapshot } from "@/data/types";
import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { builtFromData } from "@/lib/data-built";
import { SiteFooter } from "@/components/SiteFooter";
import { BenchmarkDirectory } from "@/components/benchmark/BenchmarkDirectory";
import { directoryItems, starIds } from "@/lib/benchmark-page";
import { benchmarkQuality } from "@/onboarding/quality";
import { benchmarkCommunity } from "@/lib/benchmark-community";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({ title: "AI benchmarks directory", description: "Search hundreds of AI benchmarks tracked on Priors, with live leaderboards, quality scores, and subscription cost-per-task charts.", path: "/benchmarks", image: pageCard("benchmarks", "AI benchmarks on Priors by category") });

// Counts can change without a new scrape. Only reuse the snapshot-derived rows.
const directories = new WeakMap<Snapshot, ReturnType<typeof directoryItems>>();

export default async function Page() {
  const items = await builtFromData("benchmarks", async () => {
    const snapshot = await loadSnapshot();
    // An error is never stored, so the CDN keeps its last good copy.
    if (!snapshot) throw new Error("No benchmark data");
    const community = benchmarkCommunity(starIds(snapshot));
    let rows = directories.get(snapshot);
    if (!rows) {
      rows = directoryItems(snapshot, new Map(benchmarkQuality(snapshot).map((q) => [q.id, q])), { stars: {}, uses: new Map() });
      directories.set(snapshot, rows);
    }
    const { stars, uses } = await community;
    return rows.map((row) => ({ ...row, stars: stars[row.id] ?? 0, uses: uses.get(row.id) ?? 0 }));
  });
  return (
    <main className="min-h-screen">
      <SiteHeader current="benchmarks" />
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10 grid gap-8">
        <div>
          <h1 className="text-[38px] leading-tight">Benchmarks</h1>
          <p className="text-[14.5px] text-ink-2 mt-2 max-w-[66ch]">Every benchmark has its own leaderboard and everything its publisher releases beyond the score. Where one measures cost per task, Priors adjusts it for subscription plans, so you see what a model costs to actually use.</p>
        </div>
        <BenchmarkDirectory items={items} />
      </div>
      <SiteFooter />
    </main>
  );
}
