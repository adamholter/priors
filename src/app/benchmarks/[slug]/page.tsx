import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { loadHistoryArchive, loadSnapshot } from "@/data/load";
import { BenchmarkPage } from "@/components/benchmark/BenchmarkPage";
import { JsonLd } from "@/components/JsonLd";
import { benchmarkJsonLd } from "@/lib/json-ld";
import {
  benchmarkIndex,
  benchmarkPageSnapshot,
  benchmarkSnapshot,
  benchmarkView,
  qualityView,
  starIds,
} from "@/lib/benchmark-page";
import { benchmarkCommunity } from "@/lib/benchmark-community";
import { creatorPage } from "@/lib/benchmark-creator-page";
import { benchmarkPath, resolveBenchmark } from "@/lib/benchmark-slug";
import { benchmarkMetrics, benchmarkRelatives } from "@/lib/benchmark-metrics";
import { CRAWLER_PARAM } from "@/lib/crawlers";
import { isPreviewBot, PreviewPage } from "@/lib/link-preview";
import { pageMeta } from "@/lib/site-meta";
import { computeIndex } from "@/engine";
import { formulaTitle } from "@/lib/metrics";
import { decodeIndices } from "@/lib/url";
import { framedSize, linkFrame } from "@/lib/og-chart";
import type { Benchmark, Snapshot } from "@/data/types";
import { benchmarkDescription, benchmarkStanding } from "@/lib/og-benchmark";
import { benchmarkSearchDescription, benchmarkTitle, otherNames, primaryBenchmark } from "@/lib/benchmark-seo";
import { changeDates } from "@/lib/sitemap-dates";
import { categoriesOf, categoryName } from "@/data/categories";
import { slicePeers } from "@/lib/slice-peers";

export const dynamic = "force-dynamic";

async function resolve(slug: string) {
  const snapshot = await loadSnapshot();
  // An error is never stored. A 404 would be, and the CDN would keep it.
  if (!snapshot) throw new Error("No benchmark data");
  const hit = resolveBenchmark(snapshot.benchmarks, decodeURIComponent(slug));
  return hit ? { snapshot, ...hit } : null;
}

/** Preview text: who leads and what the leader costs on a plan, else what the benchmark measures. */
function describe(snapshot: Snapshot, b: Benchmark) {
  const s = benchmarkStanding(snapshot, b.id);
  return s ? benchmarkDescription(s) : `${b.name}: ${b.description}`;
}

type Search = Promise<Record<string, string | string[] | undefined>>;
/** A chart link's settings, as the card route reads them: which chart, the page's index, view and hidden models, and the look it was copied in. */
const CHART_KEYS = [
  "c",
  "i",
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
  "bm",
  "scheme",
  "theme",
];
function chartQuery(sp: Record<string, string | string[] | undefined>): URLSearchParams {
  const q = new URLSearchParams();
  for (const key of CHART_KEYS) for (const v of [sp[key]].flat()) if (typeof v === "string" && v) q.append(key, v);
  return q;
}
const CHART_NAMES: Record<string, string> = { rankings: "leaderboard", cost: "score vs cost per task" };

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Search;
}): Promise<Metadata> {
  const found = await resolve((await params).slug);
  if (!found) return { title: "Page not found" };
  const { benchmark: b } = found;
  // A copied chart link previews that chart, with the settings and look it was copied with.
  const q = chartQuery(await searchParams),
    c = q.get("c");
  q.set("d", found.snapshot.date);
  // Named as the chart is titled: the cost chart by its pricing, a measure chart by its measure.
  const measures = c?.startsWith("metric-") ? benchmarkMetrics(benchmarkSnapshot(found.snapshot, b.id), b) : null;
  const measure =
    measures &&
    (c === "metric-explore"
      ? ([...measures.standard, ...measures.details].find((m) => m.id === q.get("bm")) ?? measures.details[0])
      : measures.standard.find((m) => `metric-${m.id}` === c));
  const custom = c === "cost" || measure ? formulaTitle(q) : undefined;
  const chart = !c
    ? null
    : custom
      ? custom
      : c === "cost"
        ? decodeIndices(q)[0]?.costBasis === "api"
          ? "score vs cost per task"
          : "score vs subscription cost per task"
        : measure
          ? `score vs ${measure.label.toLowerCase()}`
          : (CHART_NAMES[c] ?? "leaderboard");
  return pageMeta({
    title: chart ? `${b.name}: ${chart}` : benchmarkTitle(b),
    description: describe(found.snapshot, b),
    searchDescription: benchmarkSearchDescription(b, benchmarkStanding(found.snapshot, b.id)),
    path: benchmarkPath(primaryBenchmark(found.snapshot.benchmarks, b).id),
    share: `${benchmarkPath(b.id)}${c ? `?${q.toString()}` : ""}`,
    // `d` gives each day's data its own image address, so a cached preview never outlives the numbers.
    image: {
      url: `${benchmarkPath(b.id)}/opengraph-image?${c ? q.toString() : `d=${found.snapshot.date}`}`,
      ...(c && c !== "rankings" ? framedSize(linkFrame(q)) : framedSize()),
      alt: c
        ? `${b.name} ${chart} on Priors`
        : `${b.name} on Priors: the top models and what they cost per task on a subscription`,
    },
  });
}

/** A source that has failed for half a day or more: its page says its results are the last Priors read. A run or two failing is routine and passes unmentioned. */
function stuckSince(snapshot: Snapshot, b: Benchmark): string | undefined {
  const run = snapshot.sources.find((r) => r.sourceId === b.sourceId);
  if (run?.status !== "failed") return undefined;
  const since = run.failingSince;
  return since && Date.parse(run.fetchedAt) - Date.parse(since) >= 12 * 3_600_000 ? since : undefined;
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Search;
}) {
  const { slug } = await params;
  const found = await resolve(slug);
  if (!found) notFound();
  const { snapshot, benchmark: b, canonical } = found;
  const sp = await searchParams,
    query = new URLSearchParams(
      Object.entries(sp).flatMap(([k, v]) =>
        k === CRAWLER_PARAM
          ? []
          : [v]
              .flat()
              .filter((x): x is string => typeof x === "string")
              .map((x) => [k, x]),
      ),
    );
  const qs = query.size ? `?${query.toString()}` : "";
  // Temporary: this address may belong to a new benchmark by the next scrape, and browsers keep a permanent redirect.
  if (!canonical) redirect(`${benchmarkPath(b.id)}${qs}` as "/");
  if (await isPreviewBot())
    return (
      <PreviewPage title={benchmarkTitle(b)} description={describe(snapshot, b)} href={`${benchmarkPath(b.id)}${qs}`} />
    );
  const small = benchmarkSnapshot(snapshot, b.id);
  const count = new Set(
    computeIndex(small, benchmarkIndex(small, b.id), benchmarkView(small, b.id)).ranked.map((r) => r.model.id),
  ).size;
  // A copied link opens in the settings it was copied with.
  const linked = decodeIndices(query)[0];
  const base = benchmarkIndex(small, b.id);
  const initial = linked
    ? {
        ...linked,
        id: base.id,
        name: base.name,
        weights: base.weights,
        required: base.required,
        strictness: base.strictness,
        estimateMissing: false,
      }
    : undefined;
  // The quality score needs the full data (every benchmark's rows and the default lineup), so it is worked out here.
  const [community, creator, archive] = await Promise.all([
    benchmarkCommunity(starIds(snapshot)),
    creatorPage(b.id),
    loadHistoryArchive(),
  ]);
  const quality = qualityView(snapshot, b.id, community);
  // The pickers name who leads every other category and version, ranked once per snapshot.
  const siblings = benchmarkRelatives(snapshot, b),
    relatives = { ...siblings, peers: slicePeers(snapshot, siblings) };
  return (
    <>
      <JsonLd
        data={benchmarkJsonLd({
          path: benchmarkPath(primaryBenchmark(snapshot.benchmarks, b).id),
          name: b.name,
          otherNames: otherNames(b),
          description: `${benchmarkSearchDescription(b, benchmarkStanding(snapshot, b.id))} ${b.description}`,
          sourceUrl: b.url,
          modified: changeDates(snapshot, archive).benchmarks.get(b.id),
          keywords: categoriesOf(b).map(categoryName),
        })}
      />
      <BenchmarkPage
        snapshot={benchmarkPageSnapshot(small, b.id)}
        benchmarkId={b.id}
        models={count}
        relatives={relatives}
        initial={initial}
        quality={b.proxy ? undefined : quality}
        creator={creator}
        failingSince={stuckSince(snapshot, b)}
      />
    </>
  );
}
