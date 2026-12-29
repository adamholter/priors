import { SiteFooter } from "@/components/SiteFooter";
import { BenchArticle } from "@/components/methods/Methodology";
import { benchData } from "@/components/methods/method-data";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  title: "How benchmark quality scores work",
  description:
    "How Priors scores benchmark quality and recommendations using recency, new-model coverage, test-set openness, and measured task costs.",
  path: "/benchmarks/methodology",
  image: pageCard("methodology", "How benchmark scores work on Priors"),
});

export default async function Page() {
  const d = await benchData();
  return (
    <main className="min-h-screen">
      <SiteHeader current="benchmarks" />
      {d ? <BenchArticle d={d} /> : <p className="p-8 text-ink-2">Benchmark data is temporarily unavailable.</p>}
      <SiteFooter />
    </main>
  );
}
