import { SiteFooter } from "@/components/SiteFooter";
import { ScoringArticle } from "@/components/methods/Methodology";
import { scoringData } from "@/components/methods/method-data";
import { builtFromData } from "@/lib/data-built";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  title: "AI index scoring methods",
  description:
    "The three ways Priors turns a mix of AI benchmarks into one score per model: weighted average, IRT ability, and ECI-style scoring.",
  path: "/methods/scoring",
  image: pageCard("scoring", "Scoring methods on Priors"),
});

export default async function Page() {
  const d = await builtFromData(
    "scoring",
    async () => {
      const data = await scoringData();
      // An error is never stored, so the CDN keeps its last good copy.
      if (!data) throw new Error("No scoring data");
      return data;
    },
    86400,
  );
  return (
    <main className="min-h-screen">
      <SiteHeader />
      <ScoringArticle d={d} />
      <SiteFooter />
    </main>
  );
}
