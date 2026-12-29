import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { LabPage } from "@/components/lab/LabPage";
import { JsonLd } from "@/components/JsonLd";
import { isPreviewBot, PreviewPage } from "@/lib/link-preview";
import { labJsonLd } from "@/lib/json-ld";
import { labPage, resolveLab, type LabPageData } from "@/lib/lab-page";
import { labPath } from "@/lib/lab-path";
import { pageMeta } from "@/lib/site-meta";

export const dynamic = "force-dynamic";

/** "Arcee AI models", not "Arcee AI AI models". */
const labModels = (name: string) => (/\bAI$/.test(name) ? `${name} models` : `${name} AI models`);

function describe({ lab, indexName }: LabPageData): string {
  const best = lab.best
    ? `Its best model, ${lab.best.name}, is #${lab.best.rank} on ${indexName}`
    : `None of its models is ranked on ${indexName} yet`;
  return `${lab.name}'s ${lab.models === 1 ? "one AI model" : `${lab.models} AI models`} on Priors. ${best}${lab.leads ? `, and it leads ${lab.leads} benchmark${lab.leads === 1 ? "" : "s"}` : ""}.`;
}

async function find(raw: string) {
  const snapshot = await loadSnapshot();
  // An error is never stored. A 404 would be, and the CDN would keep it.
  if (!snapshot) throw new Error("No model data");
  const id = resolveLab(snapshot, decodeURIComponent(raw));
  const data = id ? labPage(snapshot, id) : null;
  return data ? { id: id!, data } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const hit = await find((await params).id);
  if (!hit) return { title: "Page not found" };
  return pageMeta({
    title: labModels(hit.data.lab.name),
    description: describe(hit.data),
    path: labPath(hit.id),
    image: {
      url: `${labPath(hit.id)}/opengraph-image`,
      width: 1200,
      height: 630,
      alt: `${hit.data.lab.name}'s AI models on Priors`,
    },
  });
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id,
    hit = await find(raw);
  if (!hit) notFound();
  // Any spelling of the lab (z-ai, glm, Zhipu) lands on its one page.
  if (decodeURIComponent(raw) !== hit.id) permanentRedirect(labPath(hit.id) as "/");
  const description = describe(hit.data);
  if (await isPreviewBot())
    return <PreviewPage title={labModels(hit.data.lab.name)} description={description} href={labPath(hit.id)} />;
  return (
    <main className="min-h-screen">
      <JsonLd data={labJsonLd({ name: hit.data.lab.name, path: labPath(hit.id), description })} />
      <SiteHeader current="models" />
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10">
        <LabPage data={hit.data} />
      </div>
      <SiteFooter />
    </main>
  );
}
