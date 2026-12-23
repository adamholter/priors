import { SiteFooter } from "@/components/SiteFooter";
import { ScoringArticle } from "@/components/methods/Methodology";
import { scoringData } from "@/components/methods/method-data";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ title: "AI index scoring methods", description: "The three ways Priors turns a mix of AI benchmarks into one score per model: weighted average, IRT ability, and ECI-style scoring.", path: "/methods/scoring", image: pageCard("scoring", "Scoring methods on Priors") });

export default async function Page() {
  const d = await scoringData();
  if (!d) throw new Error("Model data is temporarily unavailable."); // thrown, so the CDN never keeps it
  return <main className="min-h-screen">
    <SiteHeader />
    <ScoringArticle d={d} />
    <SiteFooter />
  </main>;
}
