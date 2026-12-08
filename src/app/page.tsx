import { redirect } from "next/navigation";
import BuilderPage from "./builder/page";
import { JsonLd } from "@/components/JsonLd";
import { homeJsonLd } from "@/lib/json-ld";
import { framedSize, linkFrame } from "@/lib/og-chart";
import { HOME_TITLE, pageMeta, SITE_DESCRIPTION } from "@/lib/site-meta";

export const dynamic = "force-dynamic";
// The layout's title template skips pages in its own segment, and HOME_TITLE already leads with Priors.
export const metadata = pageMeta({ title: HOME_TITLE, absoluteTitle: true, description: SITE_DESCRIPTION, path: "/", image: { url: "/og", ...framedSize(linkFrame(new URLSearchParams())), alt: "AI model rankings on Priors" } });

/** Entry point: the data, on Artificial Analysis' index. Links carrying an index go to the builder's address. Ranking stays at /rank. */
export default async function Home({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    for (const item of Array.isArray(value) ? value : value ? [value] : []) query.append(key, item);
  }
  if (sp.i != null || sp.date != null || sp.design != null || sp.handle != null) redirect(`/builder?${query}`);
  return <><JsonLd data={homeJsonLd()} /><BuilderPage params={Promise.resolve({})} searchParams={Promise.resolve(sp)} /></>;
}
