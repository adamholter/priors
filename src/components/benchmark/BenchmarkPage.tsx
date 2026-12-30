"use client";
import { usePlanResetsOn, withResetsPref } from "@/lib/plan-resets-pref";
import { useAdjustedSnapshot, useSubscriptionPlansPref, withPlansPref } from "@/lib/subscription-plans-pref";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Snapshot } from "@/data/types";
import {
  chartVariantMode,
  computeIndex,
  filterEfforts,
  rankingRows as rankingRowsOf,
  type IndexConfig,
  type RankedVariant,
} from "@/engine";
import { hasSubscriptionPrices, taskMetricData } from "@/data/task-metrics";
import { effectiveBasis } from "@/data/subscription";
import { formulaInputs } from "@/lib/metrics";
import { formatBenchValue } from "@/lib/benchmark-format";
import { benchmarkIndex, benchmarkView, hasOwnCost } from "@/lib/benchmark-page";
import { SiteFooter } from "../SiteFooter";
import { BenchmarkStars } from "./BenchmarkStar";
import { BenchmarkHeader } from "./BenchmarkHeader";
import { QualityPanel, type QualityView } from "./QualityPanel";
import { Rankings } from "../Rankings";
import { ParetoChart } from "../chart/ParetoChart";
import { ChartSettings } from "../chart/ChartSettings";
import { indexChartSettings, type EditIndex } from "../chart/index-chart-settings";
import { pickerModels } from "../chart/picker-models";
import { useScatterView } from "../chart/scatter/view";
import { HighlightContext } from "../chart/highlight";
import { STAR_CAP } from "../chart/star-menu";
import { markColor, useChartPalette } from "../chart/echarts";
import { GalleryChart, Panel } from "../page/MetricGallery";
import { INDEX_SCORE_AXIS, ScoreAxisContext, type ScoreAxis } from "../chart/score-axis";
import { BreakdownTable, SeriesChart } from "./BenchmarkExtras";
import { ResultsTable } from "./ResultsTable";
import { ExplorePanel, StandardTools } from "./SlicePickers";
import type { SlicePeers } from "@/lib/benchmark-slices";
import { metricChartOf } from "@/lib/benchmark-chart";
import { benchmarkMetrics, benchmarkSeries } from "@/lib/benchmark-metrics";
import { SiteHeader } from "@/components/SiteHeader";
import { CreatorBlocks, CreatorCover, CreatorPageProvider, type CreatorPage } from "./CreatorBlocks";
import type { EmbedRow } from "@/lib/benchmark-embed";
import { rankingTask } from "@/lib/ranking-task";
import { categoryName } from "@/data/categories";
import type { RelatedBenchmark } from "@/lib/related-benchmarks";
import { RelatedBenchmarks } from "./RelatedBenchmarks";

const fmt = formatBenchValue;

/** One benchmark on its own: who leads it, and what each result costs, priced the way a subscriber pays when the lab has a plan. */
export function BenchmarkPage({
  snapshot: base,
  benchmarkId,
  models,
  relatives,
  initial,
  quality,
  creator,
  failingSince,
  related,
}: {
  /** Other boards of its kind, from the server. */ related: RelatedBenchmark[];
  /** Since when its source has failed to scrape (see `SourceRun.failingSince`). */ failingSince?: string;
  snapshot: Snapshot;
  benchmarkId: string;
  models: number;
  relatives: {
    family: { id: string; label: string }[];
    familyLabel?: string;
    versions: { id: string; label: string }[];
    /** Who leads each of those boards, worked out by the server. */ peers?: SlicePeers;
  };
  /** Settings from a copied link. */ initial?: IndexConfig;
  /** The benchmark's quality score, its parts and its stars, from the server. Absent for token-price proxies. */ quality?: QualityView;
  /** Its verified creators and what they added, from the server. */ creator?: CreatorPage | null;
}) {
  const snapshot = useAdjustedSnapshot(base);
  const b = snapshot.benchmarks.find((x) => x.id === benchmarkId)!;
  const [config, setConfig] = useState<IndexConfig>(() => initial ?? benchmarkIndex(snapshot, benchmarkId));
  const edit = useCallback<EditIndex>((to) => setConfig((now) => ({ ...now, ...to(now) })), []);
  const resetsOn = usePlanResetsOn(),
    plansPref = useSubscriptionPlansPref();
  const result = useMemo(() => {
    const r = computeIndex(
      snapshot,
      { ...withPlansPref(withResetsPref(config, resetsOn), plansPref), variants: "all" },
      benchmarkView(snapshot, benchmarkId),
    );
    // A score that is not one reasoning effort is not labeled with the effort of the variant it sits on.
    return b.effortBasis
      ? { ...r, ranked: r.ranked.map((x) => ({ ...x, variant: { ...x.variant, effort: "default" as const } })) }
      : r;
  }, [snapshot, config, benchmarkId, resetsOn, plansPref, b.effortBasis]);
  const pal = useChartPalette();
  const rankingMode = chartVariantMode(config, "ranking"),
    paretoMode = chartVariantMode(config, "pareto");
  const rows = useMemo(() => rankingRowsOf(result.ranked, config), [result, config]);
  const metricRanked = useMemo(() => filterEfforts(result.ranked, config.efforts), [result.ranked, config.efforts]);
  const hasCost = hasOwnCost(snapshot, benchmarkId) && result.ranked.some((r) => r.costUsd != null);
  const plans = hasSubscriptionPrices(snapshot);
  const basis = effectiveBasis(config.costBasis, plans);
  // The leaderboard's cost and time columns are this benchmark's own runs, offered when it publishes either.
  const timed = useMemo(() => taskMetricData(snapshot, benchmarkId, "time").modelCount > 0, [snapshot, benchmarkId]),
    hasTask = hasCost || timed;
  const apiObs = useMemo(
    () => new Map(snapshot.observations.filter((o) => o.benchmarkId === benchmarkId).map((o) => [o.variantId, o])),
    [snapshot, benchmarkId],
  );
  const [paretoView, setParetoView] = useScatterView("benchmark-pareto");
  const [highlight, setHighlight] = useState<string[]>(() => initial?.highlight ?? []);
  // Every model with a result, ranked first, then the ones hidden, so a hidden model can be shown again.
  const listed = useMemo(
    () => pickerModels(snapshot, result, config.excludeModels, (lab) => markColor(lab.color, pal, lab.id)),
    [result, config.excludeModels, snapshot, pal],
  );
  const rankedCount = useMemo(() => new Set(result.ranked.map((r) => r.model.id)).size, [result.ranked]);
  const settings = indexChartSettings({ snapshot, config, result, models: listed, edit, plansPref, resetsOn });
  const highlightState = useMemo(
    () => ({
      items: highlight,
      set: (h: string[]) => setHighlight(h.slice(0, STAR_CAP)),
      models: listed,
      ranked: rankedCount,
      linkIndices: [{ ...config, highlight: highlight.length ? highlight : undefined }],
      curated: config.excludeModels !== undefined || config.onlyModels !== undefined,
    }),
    [highlight, listed, rankedCount, config],
  );
  const host = (() => {
    try {
      return new URL(b.url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const table = result.ranked; // best first; scores already account for direction
  const title = (name: string) => <h2 className="text-[22px] sm:text-[26px]">{name}</h2>;
  // What this benchmark publishes beyond the score: per-task measurements, sub-scores and splits, series.
  const metrics = useMemo(() => benchmarkMetrics(snapshot, b), [snapshot, b]);
  const series = useMemo(() => benchmarkSeries(snapshot, benchmarkId), [snapshot, benchmarkId]);
  const [explore, setExplore] = useState(() => metrics.details[0]?.id);
  // The measure being explored rides in the address (`bm`), so a copied link to that chart previews and opens on it.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const id = new URL(window.location.href).searchParams.get("bm");
      if (id && metrics.details.some((m) => m.id === id)) setExplore(id);
    });
    return () => cancelAnimationFrame(frame);
  }, [metrics]);
  const pickExplore = useCallback((id: string) => {
    setExplore(id);
    const url = new URL(window.location.href);
    url.searchParams.set("bm", id);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const exploring = metrics.details.find((m) => m.id === explore) ?? metrics.details[0];
  const inputs = useMemo(
    () => formulaInputs(snapshot, result.ranked, result.timeSource),
    [snapshot, result.ranked, result.timeSource],
  );
  // Charts plot the benchmark's published value (a dollar balance, an Elo), not Priors' 0 to 100 index score, when
  // higher is better there: then the frontier and "best" still mean the same thing. Bars keep the index score for length.
  const published = (r: RankedVariant) => r.values[0]?.raw;
  const plotRaw = b.higherIsBetter !== false && result.ranked.every((r) => published(r) != null);
  const axis = useMemo<ScoreAxis>(() => ({ name: b.shortName ?? b.name, format: (v) => fmt(b, v), fit: true }), [b]);
  const asPublished = useCallback(
    (list: RankedVariant[]) => (plotRaw ? list.map((r) => ({ ...r, score: published(r)! })) : list),
    [plotRaw],
  );
  const plotted = useMemo(() => asPublished(metricRanked), [asPublished, metricRanked]);
  const ci = result.ranked.some((r) => apiObs.get(r.variant.id)?.ci),
    harness = result.ranked.some((r) => apiObs.get(r.variant.id)?.harness);
  // What a creator's embed reads with `priors.rows()`: the leaderboard as it stands under the visitor's settings.
  const embedRows = useMemo<EmbedRow[]>(() => {
    const labs = new Map(snapshot.labs.map((l) => [l.id, l]));
    return rows.map((r) => {
      const lab = labs.get(r.model.labId),
        o = apiObs.get(r.variant.id);
      return {
        rank: r.rank,
        model: r.model.name,
        modelId: r.model.id,
        lab: lab?.name ?? r.model.labId,
        color: lab ? markColor(lab.color, pal, lab.id) : undefined,
        effort: r.variant.effort,
        value: r.values[0]?.raw ?? null,
        score: r.score,
        ci: o?.ci,
        costUsd: r.costUsd ?? undefined,
        released: r.model.releaseDate,
        url: `/models/${encodeURIComponent(r.model.id)}`,
      };
    });
  }, [rows, snapshot.labs, apiObs, pal]);
  const embedBenchmark = {
    id: b.id,
    name: b.name,
    unit: b.unit,
    higherIsBetter: b.higherIsBetter !== false,
    url: b.url,
  };

  return (
    <main className="min-h-screen" data-defer-plots>
      <SiteHeader current="benchmarks" />
      <CreatorPageProvider page={creator ?? null} benchmark={embedBenchmark} rows={embedRows}>
        <BenchmarkStars>
          <HighlightContext.Provider value={highlightState}>
            <ScoreAxisContext.Provider value={plotRaw ? axis : { ...INDEX_SCORE_AXIS, name: "Score (Priors scale)" }}>
              <div className="max-w-[1100px] mx-auto px-5 sm:px-8 py-10 grid gap-12">
                <CreatorCover />
                <BenchmarkHeader
                  b={b}
                  benchmarkId={benchmarkId}
                  quality={quality}
                  relatives={relatives}
                  models={models}
                  results={result.ranked.length}
                  date={snapshot.date}
                  host={host}
                  failingSince={failingSince}
                />

                <CreatorBlocks placement="above" />
                <section className="chart-panel">
                  <Rankings
                    anchor="rankings"
                    imageTitle={b.name}
                    format={(r) => {
                      const v = published(r);
                      return v != null ? fmt(b, v) : r.score.toFixed(1);
                    }}
                    title={title("Leaderboard")}
                    ranked={rows}
                    labs={snapshot.labs}
                    showEffort={rankingMode === "all" && !b.effortBasis}
                    limit={25}
                    task={
                      hasTask && config.taskColumns
                        ? rankingTask(snapshot, {
                            time: benchmarkId,
                            timeName: b.shortName ?? b.name,
                            costName: b.shortName ?? b.name,
                            subscription: hasCost && basis === "subscription",
                            showEffort: rankingMode === "all" && !b.effortBasis,
                          })
                        : undefined
                    }
                    actions={<ChartSettings {...settings.ranking(hasTask)} />}
                  />
                </section>

                <CreatorBlocks placement="below" />
                <RelatedBenchmarks items={related} category={categoryName(b.category)} />
                {quality && <QualityPanel view={quality} />}

                {hasCost && (
                  <section className="chart-panel">
                    <ParetoChart
                      formulaInputs={inputs}
                      anchor="cost"
                      basis={basis}
                      description={`${b.name} · measured cost per task${basis === "subscription" ? ", then priced by subscription where plan data exists (Real API Pricing, full allowance used)" : ""}`}
                      ranked={plotted}
                      mode={paretoMode}
                      labs={snapshot.labs}
                      height={440}
                      view={paretoView}
                      onView={setParetoView}
                      title={title(
                        basis === "subscription" ? "Score vs subscription cost per task" : "Score vs cost per task",
                      )}
                      actions={(barModels) => (
                        <ChartSettings
                          {...settings.cost(barModels, { view: paretoView, onView: setParetoView })}
                          // This benchmark's own costs: there is no other source to pick, and no speed tiers were run.
                          dataSource={undefined}
                          speedTiers={undefined}
                        />
                      )}
                    />
                  </section>
                )}

                {series.map((sr) => (
                  <section key={sr.id} className="chart-panel grid gap-2">
                    {title(sr.label)}
                    <p className="cap">
                      As published by {host || "the benchmark"}, one line per run · follows the leaderboard&rsquo;s
                      model and effort settings
                    </p>
                    <SeriesChart series={sr} ranked={rows} labs={snapshot.labs} />
                  </section>
                ))}

                {(metrics.standard.length > 0 || metrics.details.length > 0) && (
                  <section className="grid">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 border-ink pb-2">
                      <h2 className="text-[22px] sm:text-[26px]">More from this benchmark</h2>
                      <span className="cap whitespace-nowrap">
                        {metrics.standard.length + metrics.details.length} published measures
                      </span>
                    </div>
                    {metrics.standard.map((m, i) => (
                      <Panel
                        key={m.id}
                        anchor={`metric-${m.id}`}
                        title={m.label}
                        desc={`${m.values.size} results · lower is better`}
                        defaultOpen={i === 0}
                        tools={<StandardTools metric={m} ranked={plotted} labs={snapshot.labs} />}
                      >
                        <GalleryChart
                          id={`bench-${m.id}`}
                          anchor={`metric-${m.id}`}
                          title={m.label}
                          chart={metricChartOf(m, b.name)}
                          ranked={plotted}
                          defaultMode="all"
                          labs={snapshot.labs}
                          settings={settings.chart}
                          inputs={inputs}
                        />
                      </Panel>
                    ))}
                    {exploring && (
                      <ExplorePanel
                        details={metrics.details}
                        exploring={exploring}
                        pick={pickExplore}
                        defaultOpen={!metrics.standard.length}
                        ranked={plotted}
                        labs={snapshot.labs}
                        chart={
                          <GalleryChart
                            key={exploring.id}
                            id={`bench-explore`}
                            anchor="metric-explore"
                            title={exploring.label}
                            chart={metricChartOf(exploring, b.name)}
                            ranked={plotted}
                            defaultMode="all"
                            labs={snapshot.labs}
                            settings={settings.chart}
                            inputs={inputs}
                          />
                        }
                      />
                    )}
                  </section>
                )}

                {metrics.groups.length > 0 && (
                  <section className="grid gap-3">
                    <div className="flex items-baseline justify-between gap-x-4 border-b hairline pb-2">
                      <h2 className="text-[22px] sm:text-[26px]">Breakdown</h2>
                      <span className="cap">darker is better within each column · click a column to sort</span>
                    </div>
                    <BreakdownTable groups={metrics.groups} ranked={rows} />
                  </section>
                )}

                <ResultsTable
                  table={table}
                  b={b}
                  hasCost={hasCost}
                  basis={basis}
                  apiObs={apiObs}
                  ci={ci}
                  harness={harness}
                  standard={metrics.standard}
                  labs={snapshot.labs}
                />
              </div>
            </ScoreAxisContext.Provider>
          </HighlightContext.Provider>
        </BenchmarkStars>
      </CreatorPageProvider>
      <SiteFooter />
    </main>
  );
}
