import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { PageTransition } from "@/components/PageTransition";
import { claimItems } from "@/lib/benchmark-claim";
import { pageMeta } from "@/lib/site-meta";
import { ClaimBenchmark } from "./ClaimBenchmark";

export const dynamic = "force-dynamic";
// Found from the footer only: no header link, no sitemap entry, no search entry.
export const metadata: Metadata = pageMeta({ title: "Claim a benchmark", description: "Made a benchmark that is on Priors? Claim its page and edit it.", path: "/benchmarks/claim" });

export default async function Page() {
  const snapshot = await loadSnapshot();
  return (
    <PageTransition><main className="min-h-screen">
      <SiteHeader current="benchmarks" />
      <div className="max-w-[720px] mx-auto px-4 sm:px-8 py-12 grid gap-8 content-start min-h-[64vh]">
        <div>
          <h1 className="text-[36px] leading-[1.15]">Claim a benchmark</h1>
          <p className="text-[16px] text-ink-2 leading-relaxed mt-3 max-w-[56ch]">If you made it, its page is yours to edit. Adam checks that it&rsquo;s yours first.</p>
        </div>
        <ClaimBenchmark items={snapshot ? claimItems(snapshot) : []} />
      </div>
      <SiteFooter />
    </main></PageTransition>
  );
}
