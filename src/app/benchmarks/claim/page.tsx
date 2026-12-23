import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { claimItems } from "@/lib/benchmark-claim";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { ClaimBenchmark } from "./ClaimBenchmark";

export const dynamic = "force-dynamic";
// Found from the footer and the sitemap only: no header link, no search entry.
export const metadata: Metadata = pageMeta({ title: "Claim a benchmark", description: "Built an AI benchmark listed on Priors? Verify ownership to claim its page, customize its description, and add interactive blocks.", path: "/benchmarks/claim", image: pageCard("claim", "Claim your benchmark's page on Priors") });

export default async function Page() {
  const snapshot = await loadSnapshot();
  if (!snapshot) throw new Error("No benchmark snapshot available."); // thrown, so the CDN never keeps it
  return <PageTransition>
    <Stage title="Claim a benchmark" lead="If you made it, its page is yours to edit. Adam checks that it’s yours first." current="benchmarks">
      <div className="min-h-[36vh]"><ClaimBenchmark items={claimItems(snapshot)} /></div>
    </Stage>
  </PageTransition>;
}
