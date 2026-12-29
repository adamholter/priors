import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { LabList } from "@/components/lab/LabList";
import { labDirectory } from "@/lib/lab-page";
import { modelDirectory } from "@/lib/model-directory";
import { pageCard, pageMeta } from "@/lib/site-meta";

export const dynamic = "force-dynamic";
export const metadata: Metadata = pageMeta({
  title: "AI labs ranked by their best models",
  description:
    "Compare every AI lab tracked on Priors: best-ranked model, how many models are ranked, and how many benchmarks each lab leads.",
  path: "/labs",
  image: pageCard("labs", "AI labs ranked by their best model on Priors"),
});

export default async function Page() {
  const snapshot = await loadSnapshot();
  // An error is never stored, so the CDN keeps its last good copy.
  if (!snapshot) throw new Error("No model data");
  const { labs, indexName } = labDirectory(snapshot);
  const ranked = modelDirectory(snapshot).items.flatMap(({ id, name, labId, rank, score }) =>
    rank != null && score != null ? [{ id, name, labId, rank, score }] : [],
  );
  return (
    <main className="min-h-screen">
      <SiteHeader current="models" />
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10 grid gap-8">
        <div className="grid gap-2">
          <h1 className="text-[38px] leading-tight">Labs</h1>
          <p className="text-[13.5px] text-ink-2 max-w-[70ch]">
            Ranked by each lab&apos;s best model on {indexName}. &ldquo;First on&rdquo; counts the benchmarks where its
            best model beats every other lab&apos;s best.
          </p>
        </div>
        <LabList labs={labs} ranked={ranked} />
      </div>
      <SiteFooter />
    </main>
  );
}
