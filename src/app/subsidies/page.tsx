import type { Metadata } from "next";
import { PlanResets } from "@/components/PlanResets";
import { PlanSubsidies } from "@/components/PlanSubsidies";
import { SiteFooter } from "@/components/SiteFooter";
import { loadSnapshot } from "@/data/load";
import { modelScores, subsidySellers } from "@/lib/model-availability";
import { livePromos, resetView } from "@/lib/plan-resets-view";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "AI subscription plan subsidies",
  description:
    "Compare how much API-equivalent usage each AI subscription plan gives per dollar on Priors, broken down model by model.",
  path: "/subsidies",
  image: pageCard("subsidies", "API value per dollar on AI subscription plans"),
});

export default async function Subsidies() {
  const snapshot = await loadSnapshot();
  const sellers = snapshot ? subsidySellers(snapshot) : [],
    labColors = Object.fromEntries((snapshot?.labs ?? []).map((l) => [l.id, l.color]));
  return (
    <main className="min-h-dvh">
      <SiteHeader />
      <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-10">
        <h1 className="text-[36px] leading-tight">Plan subsidies</h1>
        <p className="text-ink-2 text-[14px] mt-1">
          API value per dollar on each plan. Data from{" "}
          <a className="underline" href="https://newsletter.semianalysis.com/p/anthropic-subscriptions-offer-5x">
            SemiAnalysis
          </a>{" "}
          and{" "}
          <a className="underline" href="https://realapipricing.com">
            Real API Pricing
          </a>
          .
        </p>
        <div className="mb-8">
          {snapshot &&
            livePromos(snapshot).map((p) => (
              <p key={p.lab} className="text-[14px] mt-2">
                <a className="underline" href={p.url}>{`${p.plan} plans have ${p.multiple}x usage until ${p.until}`}</a>
                , counted below.
              </p>
            ))}
        </div>
        {sellers.length ? (
          <PlanSubsidies sellers={sellers} labColors={labColors} scores={snapshot ? modelScores(snapshot) : {}} />
        ) : (
          <p className="cap py-16 text-center">No plan data right now.</p>
        )}
        {snapshot && <PlanResets view={resetView(snapshot)} labColors={labColors} />}
      </div>
      <SiteFooter />
    </main>
  );
}
