import { publishedSI } from "@/data/singularity";
import type { Snapshot } from "@/data/types";
import { preload } from "react-dom";
import type { Metadata } from "next";
import { framedSize, linkFrame } from "@/lib/og-chart";
import { BuilderLoader, type RankingPreview } from "@/components/BuilderLoader";
import { chartVariantMode, computeIndex, DATA_PAGE_VIEW, rankingRows } from "@/engine";
import { defaultScoreMix } from "@/onboarding/defaults";
import { onCurrentAA } from "@/data/aa-index";
import { liveCore, loadSnapshot } from "@/data/load";
import { decodeIndices, prettyQuery } from "@/lib/url";
import { BUILDER_DESCRIPTION, indexSummary, pageMeta, previewText, SITE_IMAGE } from "@/lib/site-meta";
import { chartTitle } from "@/lib/metrics";
import { RADAR_PARAM_KEYS } from "@/components/chart/radar-view";
import { formatMetric, type AnswerChart } from "@/lib/answer-chart";
import { chartFromLink } from "@/agent/link-chart";
import { isPreviewBot, PreviewPage } from "@/lib/link-preview";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

/** "Opus 5.5 low 55.2, GPT-5.6 Sol max 50.9": what a bar chart shows, for the preview text. */
function chartGist(c: AnswerChart): string | undefined {
  return c.kind === "bar" ? c.items.map((i) => `${i.label} ${formatMetric(c.metric, i.value)}`).join(", ") : undefined;
}

async function cardFor(sp: SP) {
  const query = new URLSearchParams();
  for (const key of [
    "i",
    "design",
    "handle",
    "chart",
    "date",
    "c",
    "cv",
    "cm",
    "cs",
    "ls",
    "ch",
    "cf",
    "fx",
    "cb",
    "xe",
    "xs",
    "xv",
    "pv",
    "scheme",
    "theme",
    ...RADAR_PARAM_KEYS,
  ]) {
    const value = sp[key];
    for (const item of Array.isArray(value) ? value : value ? [value] : []) query.append(key, item);
  }
  const linked = decodeIndices(query)[0],
    snapshot = linked ? await loadSnapshot() : null;
  const index = linked && snapshot ? onCurrentAA(snapshot, linked) : linked;
  const chart = typeof sp.c === "string" ? sp.c : undefined;
  const ct = chartTitle(chart, query);
  // An assistant chart's link: the card is that chart, titled for it.
  if (typeof sp.chart === "string" && typeof sp.i === "string") {
    const r = await chartFromLink(sp.i, sp.chart, typeof sp.date === "string" ? sp.date : undefined);
    if ("chart" in r)
      return {
        query,
        title: r.chart.title,
        desc: previewText([`${index?.name ?? "Priors"} index.`, chartGist(r.chart)]),
      };
  }
  // No index in the link: the data page, canonicalized to `/` so bare `/builder` does not split SEO equity.
  const base = index?.name ?? "Index builder";
  const title = ct ? `${base} · ${ct}` : base;
  const summary = index && snapshot ? indexSummary(snapshot, index) : undefined;
  const desc = summary ? previewText([ct ? `${ct}: ${summary}` : summary]) : index ? undefined : BUILDER_DESCRIPTION;
  return { query, title, desc };
}

export async function generateMetadata({ searchParams }: PageProps<"/builder">): Promise<Metadata> {
  const { query, title, desc } = await cardFor(await searchParams);
  const image = query.size
    ? { url: `/og?${query}`, ...framedSize(linkFrame(query)), alt: `${title} on Priors` }
    : SITE_IMAGE;
  return pageMeta({
    title,
    description: desc,
    path: "/",
    share: query.size ? `/builder?${prettyQuery(query)}` : "/builder",
    image,
  });
}

/** The top of the default ranking, in the HTML: on slow 4G the dataset takes about 8 seconds, and this is most of what a first visit came for. */
const previews = new WeakMap<Snapshot, RankingPreview>();
function rankingPreview(snapshot: Snapshot): RankingPreview {
  const cached = previews.get(snapshot);
  if (cached) return cached;
  const mix = defaultScoreMix(snapshot);
  const rows = rankingRows(computeIndex(snapshot, { ...mix, variants: "all" }, DATA_PAGE_VIEW).ranked, mix).slice(
    0,
    20,
  );
  const labs = snapshot.labs.filter((l) => rows.some((r) => r.model.labId === l.id));
  const preview = {
    name: mix.name,
    si: publishedSI(mix),
    labs,
    showEffort: chartVariantMode(mix, "ranking") === "all",
    rows: rows.map(({ model, variant, rank, score, method, eciScale, mixedEfforts }) => ({
      model: { id: model.id, name: model.name, labId: model.labId },
      variant: { id: variant.id, effort: variant.effort, sourceModel: variant.sourceModel },
      rank,
      score,
      method,
      eciScale,
      mixedEfforts,
    })),
  };
  previews.set(snapshot, preview);
  return preview;
}

export default async function Home({ searchParams }: PageProps<"/builder">) {
  const sp = await searchParams;
  if (await isPreviewBot()) {
    // Link-preview crawlers cap response size — give them the tags plus a tiny body, not the app.
    const { query, title, desc } = await cardFor(sp);
    return (
      <PreviewPage title={title} description={desc} href={query.size ? `/builder?${prettyQuery(query)}` : "/builder"} />
    );
  }
  const i = sp.i == null ? [] : Array.isArray(sp.i) ? sp.i : [sp.i];
  // Starts the data with the page instead of after its scripts have run. The loader (snapshot-sync.ts) fetches the address it reads from this
  // tag. Naming the version lets the CDN keep the file until the next publish; without one it keeps it for a minute.
  // Search bots also receive this lightweight SSR preview (under 450 KB) rather than a 13 MB serialized snapshot that exceeds Googlebot's 2 MB HTML cap.
  const snapshot = i.length ? null : await loadSnapshot(),
    version = (snapshot ?? (await liveCore()))?.generatedAt;
  preload(`/api/snapshot?view=core&packed=2${version ? `&version=${encodeURIComponent(version)}` : ""}`, {
    as: "fetch",
    crossOrigin: "anonymous",
  });
  return <BuilderLoader initialIndices={decodeIndices(i)} preview={snapshot ? rankingPreview(snapshot) : undefined} />;
}
