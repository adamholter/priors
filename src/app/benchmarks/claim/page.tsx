import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { claimItems } from "@/lib/benchmark-claim";
import { pageMeta } from "@/lib/site-meta";
import { ClaimBenchmark } from "./ClaimBenchmark";

export const dynamic = "force-dynamic";
// Found from the footer only: no header link, no sitemap entry, no search entry.
export const metadata: Metadata = pageMeta({ title: "Claim a benchmark", description: "Made a benchmark that is on Priors? Claim its page and edit it.", path: "/benchmarks/claim" });

export default async function Page() {
  const snapshot = await loadSnapshot();
  return <PageTransition>
    <Stage title="Claim a benchmark" lead="If you made it, its page is yours to edit. Adam checks that it’s yours first." current="benchmarks">
      <div className="min-h-[36vh]"><ClaimBenchmark items={snapshot ? claimItems(snapshot) : []} /></div>
    </Stage>
  </PageTransition>;
}
