import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { SiteFooter } from "@/components/SiteFooter";
import { ModelDirectory } from "@/components/model/ModelDirectory";
import { builtFromData } from "@/lib/data-built";
import { modelDirectory } from "@/lib/model-directory";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "AI models: benchmarks, cost and speed",
  description:
    "Search every AI model tracked on Priors by lab. Compare rankings, release dates, benchmark coverage, speed, and subscription cost per task.",
  path: "/models",
  image: pageCard("models", "AI models ranked on Priors"),
});

export default async function Page() {
  const { items, indexName } = await builtFromData("models", async () => {
    const snapshot = await loadSnapshot();
    // An error is never stored, so the CDN keeps its last good copy.
    if (!snapshot) throw new Error("No model data");
    return modelDirectory(snapshot);
  });
  return (
    <main className="min-h-screen">
      <SiteHeader current="models" />
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10 grid gap-8">
        <h1 className="text-[38px] leading-tight">Models</h1>
        <ModelDirectory items={items} indexName={indexName} />
      </div>
      <SiteFooter />
    </main>
  );
}
