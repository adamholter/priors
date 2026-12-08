import { SiteFooter } from "@/components/SiteFooter";
import { ScoringArticle } from "@/components/methods/Methodology";
import { scoringData } from "@/components/methods/method-data";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ title: "AI index scoring methods", description: "The three ways Priors turns a mix of AI benchmarks into one score per model: weighted average, IRT ability, and ECI-style scoring.", path: "/methods/scoring", image: pageCard("scoring", "Scoring methods on Priors") });

export default async function Page() {
  const d = await scoringData();
  return <main className="min-h-screen">
    <SiteHeader />
    {d ? <ScoringArticle d={d} /> : <p className="p-8 text-ink-2">Model data is temporarily unavailable.</p>}
    <SiteFooter />
  </main>;
}
