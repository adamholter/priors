import { hasSingularity } from "@/data/singularity";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { loadSnapshot } from "@/data/load";
import { ModelLoader } from "@/components/model/ModelLoader";
import { JsonLd } from "@/components/JsonLd";
import { CRAWLER_PARAM } from "@/lib/crawlers";
import { isPreviewBot, isSearchBot, PreviewPage } from "@/lib/link-preview";
import { modelJsonLd } from "@/lib/json-ld";
import { labPath } from "@/lib/lab-path";
import { defaultConfig, type IndexConfig } from "@/engine";
import { defaultPreset, modelView, presetConfig } from "@/lib/model-view";
import { OWN_KEY, OWN_PARAM } from "@/lib/model-ranking-param";
import { ownRanking, sizeOf, summarize } from "@/lib/model-ranks";
import type { RankSummary } from "@/lib/model-rank-text";
import { modelAvailability } from "@/lib/model-availability";
import { pageMeta } from "@/lib/site-meta";
import { modelDescription, modelStanding } from "@/lib/og-model";
import { modelTab } from "@/lib/model-tabs";
import { modelAlias } from "@/lib/model-slug";
import { benchmarkLinks, modelTitle } from "@/lib/benchmark-seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const snap = await loadSnapshot();
  const m = snap?.models.find((x) => x.id === id);
  if (!m || !snap) return { title: "Page not found" };
  const s = modelStanding(snap, id);
  return pageMeta({
    title: modelTitle(m),
    description: s
      ? modelDescription(s)
      : `How ${m.name} scores on every benchmark Priors tracks, by reasoning effort.`,
    path: `/models/${id}`,
    data: `models/${encodeURIComponent(id)}`,
    image: {
      url: `/models/${id}/opengraph-image?d=${snap.date}`,
      width: 1200,
      height: 630,
      alt: `${m.name} on Priors: index score, rank and strengths across benchmarks`,
    },
  });
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams,
    { r, tab } = sp;
  const snapshot = await loadSnapshot();
  // An error is never stored. A 404 would be, and the CDN would keep it.
  if (!snapshot) throw new Error("No model data");
  const m = snapshot.models.find((x) => x.id === id);
  if (!m) {
    const alias = modelAlias(snapshot.models, id);
    if (!alias) notFound();
    const query = new URLSearchParams(
      Object.entries(sp).flatMap(([k, v]) =>
        k === CRAWLER_PARAM
          ? []
          : [v]
              .flat()
              .filter((x): x is string => typeof x === "string")
              .map((x) => [k, x]),
      ),
    );
    redirect(`/models/${encodeURIComponent(alias)}${query.size ? `?${query}` : ""}` as "/");
  }
  if (await isPreviewBot()) {
    // Link-preview crawlers cap response size — give them the tags plus a tiny body, not the app.
    const s = modelStanding(snapshot, id);
    return (
      <PreviewPage
        title={modelTitle(m)}
        description={
          s ? modelDescription(s) : `How ${m.name} scores on every benchmark Priors tracks, by reasoning effort.`
        }
        href={`/models/${id}`}
      />
    );
  }
  // Everything on the page is in the response, worked out here. The visitor's browser needs the full dataset only for rankings of their own (`ModelLoader`).
  const costConfig = defaultConfig(snapshot),
    named = r === "aa" || r === "general" || (r === "si" && hasSingularity(snapshot));
  let key = named ? `preset:${r}` : defaultPreset(snapshot, id),
    config = presetConfig(snapshot, key);
  let view = modelView(snapshot, id, config, costConfig);
  // A model no standard ranking places is ranked on its own benchmarks, selected for it unless the link names a standard ranking.
  const own = r === OWN_PARAM || !view.mine.length ? ownRanking(snapshot, id) : null;
  if (own && !named) {
    key = OWN_KEY;
    config = own.config;
    view = modelView(snapshot, id, config, costConfig);
  }
  // A model nothing places has only its benchmark list to show, so it comes with the page instead of on request.
  if (!view.mine.length) view = modelView(snapshot, id, config, costConfig, { inlineOthers: true });
  // The picker lists where the model stands in each ranking on offer; the one on screen is read from its view.
  const here = view.mine.length ? { rank: view.place + 1, of: view.models, loose: view.loose } : null;
  const listed: [string, IndexConfig][] = [
    ["preset:general", presetConfig(snapshot, "preset:general")],
    ["preset:aa", presetConfig(snapshot, "preset:aa")],
    ...(own ? [[OWN_KEY, own.config] as [string, IndexConfig]] : []),
  ];
  if (hasSingularity(snapshot)) listed.push(["preset:si", presetConfig(snapshot, "preset:si")]);
  const ranks = Object.fromEntries(
    listed.map(([k, c]): [string, RankSummary] => [
      k,
      k === key ? { ...sizeOf(c), standing: here } : summarize(snapshot, c, id),
    ]),
  );
  const standing = modelStanding(snapshot, id);
  const desc = standing
    ? modelDescription(standing)
    : `How ${m.name} scores on every benchmark Priors tracks, by reasoning effort.`;
  const lab = snapshot.labs.find((l) => l.id === m.labId);
  const searching = await isSearchBot(),
    searchSummary = searching && standing ? desc : undefined;
  return (
    <>
      <JsonLd
        data={modelJsonLd({
          id: m.id,
          name: m.name,
          description: desc,
          labName: lab?.name,
          labPath: lab ? labPath(lab.id) : undefined,
          releaseDate: m.releaseDate,
        })}
      />
      <ModelLoader
        view={view}
        availability={modelAvailability(snapshot, id)}
        rankingKey={key}
        modelId={id}
        rank={typeof r === "string" ? r : undefined}
        tab={modelTab(tab)}
        summary={searchSummary}
        links={searching ? benchmarkLinks(snapshot, id) : undefined}
        ranks={ranks}
        own={own ?? undefined}
        data={{ date: snapshot.date, version: snapshot.generatedAt }}
      />
    </>
  );
}
