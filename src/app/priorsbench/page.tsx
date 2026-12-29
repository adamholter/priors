import Link from "next/link";
import { loadSnapshot } from "@/data/load";
import { SiteFooter } from "@/components/SiteFooter";
import { PriorsBenchBoard } from "@/components/PriorsBenchBoard";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { HALF_LIFE_DAYS, MIN_RANKINGS } from "@/lib/priorsbench";
import type { BoardData } from "@/lib/priorsbench-board";
import { priorsBenchBoard } from "@/lib/priorsbench-cached";
import { parseExploreSearch } from "@/lib/priorsbench-explore";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  title: "PriorsBench: community AI leaderboard",
  description:
    "The AI models people rank highest on Priors: a live Elo leaderboard built from community head-to-head rankings, records, and history.",
  path: "/priorsbench",
  image: pageCard("priorsbench", "PriorsBench: the models people rank highest on Priors"),
});

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [snapshot, sp] = await Promise.all([loadSnapshot(), searchParams]);
  let data: BoardData | null = null;
  try {
    data = await priorsBenchBoard(snapshot?.date ?? "");
  } catch (e) {
    console.error("PriorsBench failed", e);
  }
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") params.set(k, v);
  const initial = data ? parseExploreSearch(params.toString(), data.views) : undefined;
  return (
    <main className="min-h-screen">
      <SiteHeader />
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8 py-10 sm:py-12 grid gap-12">
        {data ? (
          <PriorsBenchBoard data={data} initial={initial} />
        ) : (
          <div className="grid gap-4">
            <h1 className="font-serif text-[40px] sm:text-[52px] leading-none text-ink">PriorsBench</h1>
            <p className="text-ink-2">The rankings could not be loaded. Try again in a minute.</p>
          </div>
        )}

        <details className="max-w-[720px] text-[14px] leading-[1.7] text-ink-2">
          <summary className="disclosure text-ink w-fit hit">How it&rsquo;s scored</summary>
          <ul className="mt-3 grid gap-1.5 list-disc pl-5">
            <li>
              You can{" "}
              <Link href="/rank" className="text-indigo hover:underline">
                rank without signing in
              </Link>
              . We count one submission per browser per day, limit votes from shared networks and let you redo your
              personal ranking as often as you like.
            </li>
            <li>
              Each ranking counts every higher model as beating every lower one, fitted with Bradley-Terry on the Elo
              scale (400 points apart means placed higher 10 times in 11).
            </li>
            <li>
              Recent rankings count more: weight halves every {HALF_LIFE_DAYS} days. A model needs {MIN_RANKINGS}{" "}
              rankings.
            </li>
            <li>
              Rank range comes from 95% intervals over 100 resamples. A repeated lineup within a day counts once, and no
              day counts more than three times a typical day.
            </li>
            <li>
              It measures belief, not ability, so it is never in a default mix. It is also on the{" "}
              <Link href="/benchmarks/priorsbench" className="text-indigo hover:underline">
                benchmark list
              </Link>
              .
            </li>
          </ul>
        </details>
      </div>
      <SiteFooter />
    </main>
  );
}
