"use client";
import { memo, useDeferredValue, type ReactNode } from "react";
import { withSpeedTiers, speedTierLegend } from "@/data/speed-tiers";
import { effectiveBasis } from "@/data/subscription";
import { costDescription, hasSubscriptionPrices } from "@/data/task-metrics";
import type { Snapshot } from "@/data/types";
import { chartVariantMode, filterEfforts, rankingRows, type IndexConfig, type IndexResult } from "@/engine";
import { setHighlightParams, viewParam } from "@/lib/highlight-link";
import { formulaInputs, pickPoints, speedChart } from "@/lib/metrics";
import type { everyVersion } from "@/lib/model-lineage";
import { sectionTab, tabKey } from "@/lib/page-layout";
import { indexTask } from "@/lib/ranking-task";
import { withPlansPref } from "@/lib/subscription-plans-pref";
import type { Section } from "../../../convex/validators";
import { anchorOf } from "../chart/ChartLink";
import { ChartMethod } from "../chart/ChartMethod";
import { ChartSettings } from "../chart/ChartSettings";
import { markColor, type ChartPalette } from "../chart/echarts";
import { HighlightContext } from "../chart/highlight";
import { indexChartSettings, type EditIndex } from "../chart/index-chart-settings";
import { ParetoChart } from "../chart/ParetoChart";
import { pickerModels } from "../chart/picker-models";
import { indexScoreAxis, ScoreAxisContext } from "../chart/score-axis";
import { toOwnerView, useScatterView, type OwnerView } from "../chart/scatter/view";
import type { ScatterView } from "../chart/scatter-option";
import { SpeedChart } from "../chart/SpeedChart";
import { STAR_CAP } from "../chart/star-menu";
import { RankColumns } from "../RankColumns";
import { Rankings } from "../Rankings";
import { MetricGallery } from "./MetricGallery";
import { ProfileCharts } from "./ProfileCharts";
import { BenchmarkSection, Heading, LinksSection, TextSection, type SectionProps } from "./section-text";

/** Everything a section is drawn from besides itself. While editing, a section draws again only when this or the section changes (EditedSection). */
export interface SectionPage {
  /** The page's indices as the charts draw them. */
  indices: IndexConfig[];
  results: Map<string, IndexResult>;
  versions: Map<string, ReturnType<typeof everyVersion>>;
  snapshot: Snapshot;
  palette: ChartPalette;
  accent: string;
  wide: boolean;
  editing: boolean;
  /** The display settings each index shows on a plain link. */
  savedViews: Map<string, IndexConfig>;
  resetsOn: boolean;
  plansPref: Record<string, string>;
  /** Models new since this visitor last looked. */
  fresh: Set<string>;
  editIndex: (id: string, change: Parameters<EditIndex>[0]) => void;
  patchSection: SectionProps["patchSection"];
}
/** An index's chart sections, drawn as the data page draws its charts: one at a time under their names, where the first of them sits. */
export interface ChartBlock {
  sections: Section[];
  /** The chart an old link names by its title. */
  resolve: (c: string) => string;
}

/** A section as the page shows it, or nothing when it has nothing to show. */
export function drawSection(page: SectionPage, section: Section, block?: ChartBlock): ReactNode {
  const { indices, results, snapshot, editing, patchSection } = page;
  const index = indices.find((i) => i.id === sectionTab(section, indices)),
    result = index && results.get(index.id);
  const subscription = effectiveBasis(index?.costBasis, hasSubscriptionPrices(snapshot)) === "subscription";
  const title = section.title ?? defaultTitle(section, index?.name, subscription),
    props = { section, editing, patchSection };
  switch (section.kind) {
    case "text":
      return <TextSection key={section.id} {...props} />;
    case "links":
      return <LinksSection key={section.id} {...props} title={title} accent={page.accent} />;
    case "benchmark":
      return section.benchmarkId || editing ? (
        <BenchmarkSection key={section.id} {...props} title={title} snapshot={snapshot} />
      ) : null;
    case "rankings":
    case "pareto":
    case "speed":
    case "gallery":
      return index && result ? (
        <IndexSection key={section.id} {...{ page, section, block, index, result, title }} />
      ) : null;
    default:
      return null;
  }
}

function defaultTitle(s: Section, indexName?: string, subscription = false) {
  switch (s.kind) {
    case "rankings":
      return indexName ?? "Rankings";
    case "pareto":
      return `${indexName ?? "Score"} vs ${subscription ? "subscription " : ""}cost per task`;
    case "speed":
      return `${indexName ?? "Score"} vs speed`;
    case "gallery":
      return "More metrics";
    case "benchmark":
      return "Benchmark";
    case "links":
      return "Links";
    default:
      return "";
  }
}

/** A section drawn from one of the page's indices: its leaderboard, or its charts. */
function IndexSection({
  page,
  section: s,
  block,
  index: idx,
  result: r,
  title,
}: {
  page: SectionPage;
  section: Section;
  block?: ChartBlock;
  index: IndexConfig;
  result: IndexResult;
  title: string;
}) {
  const { indices, snapshot, palette, editing, savedViews, resetsOn, plansPref, fresh, wide, patchSection } = page;
  const versions = page.versions.get(idx.id)!,
    head = { section: s, editing, patchSection, title };
  const edit: EditIndex = (change) => page.editIndex(idx.id, change);
  const models = pickerModels(snapshot, r, idx.excludeModels, (lab) => markColor(lab.color, palette, lab.id));
  const settings = indexChartSettings({ snapshot, config: idx, result: r, models, edit, plansPref, resetsOn });
  const rankingMode = chartVariantMode(idx, "ranking"),
    paretoMode = chartVariantMode(idx, "pareto");
  const tierPlans = withPlansPref(idx, plansPref).subscriptionPlans,
    metricRanked = filterEfforts(r.ranked, idx.efforts),
    metricEstimated = filterEfforts(r.estimated, idx.efforts),
    costRanked = withSpeedTiers(metricRanked, snapshot, idx.speedTiers, tierPlans, { chart: "cost" }),
    speedRanked = withSpeedTiers(metricRanked, snapshot, idx.speedTiers, tierPlans, { chart: "speed" });
  const highlight = {
    items: idx.highlight ?? [],
    indexId: tabKey(indices, idx),
    view: viewParam(idx, savedViews.get(idx.id)),
    set: (h: string[]) => {
      h = h.slice(0, STAR_CAP);
      edit(() => ({ highlight: h.length ? h : undefined }));
      const url = setHighlightParams(new URL(window.location.href), tabKey(indices, idx), h);
      window.history.replaceState(null, "", url.toString());
    },
    models,
    ranked: new Set(r.ranked.map((v) => v.model.id)).size,
    curated: idx.excludeModels !== undefined || idx.onlyModels !== undefined,
    setModelHidden: settings.setModelHidden,
  };

  const draw = () => {
    if (block) {
      const cost = block.sections.find((x) => x.kind === "pareto"),
        gallery = block.sections.find((x) => x.kind === "gallery");
      return (
        <ProfileCharts
          model={{
            snapshot,
            active: idx,
            edit,
            result: r,
            versions,
            metricRanked,
            metricEstimated,
            costRanked,
            speedRanked,
            paretoMode,
            settings,
          }}
          costId={cost?.id}
          costView={cost?.view}
          gallery={!!gallery}
          metrics={gallery?.metrics}
          speed={block.sections.some((x) => x.kind === "speed")}
          height={wide ? 580 : 420}
          resolve={block.resolve}
        />
      );
    }
    if (s.kind === "gallery")
      return (
        <section className="chart-panel min-w-0">
          <Heading {...head} className={`text-[21px] sm:text-[24px] ${editing ? "mb-1" : "mb-3"}`} />
          <MetricGallery
            tiers={{ ranked: speedRanked, settings: settings.speedTiers }}
            layout={s.metrics}
            editing={editing}
            onLayout={(metrics) => patchSection(s.id, { metrics })}
            timeSource={idx.timeSource}
            onTimeSourceChange={(timeSource) => edit(() => ({ timeSource }))}
            ranked={metricRanked}
            estimated={metricEstimated}
            mode={paretoMode}
            snapshot={snapshot}
            labs={snapshot.labs}
            benchmarks={r.benchmarks}
            config={idx}
            settings={settings.chart}
          />
        </section>
      );
    if (s.kind === "rankings")
      return (
        <section className="chart-panel min-w-0">
          <Rankings
            list={RankColumns}
            fresh={fresh}
            imageTitle={title}
            anchor={anchorOf(title)}
            title={<Heading {...head} className="text-[21px] sm:text-[24px]" />}
            actions={<ChartSettings {...settings.ranking()} />}
            task={indexTask(snapshot, idx, rankingMode === "all", r.ranked)}
            ranked={rankingRows(r.ranked, idx)}
            showEffort={rankingMode === "all"}
            labs={snapshot.labs}
            limit={20}
          />
        </section>
      );
    if (s.kind === "pareto")
      return (
        <section className="chart-panel min-w-0">
          <WithView
            id={`pareto-${s.id}`}
            owner={s.view}
            onOwner={editing ? (view) => patchSection(s.id, { view }) : undefined}
          >
            {(paretoView, setParetoView) => (
              <ParetoChart
                everyVersion={versions}
                formulaInputs={formulaInputs(snapshot, r.ranked, r.timeSource)}
                basis={effectiveBasis(idx.costBasis, hasSubscriptionPrices(snapshot))}
                description={costDescription(
                  r.costSource,
                  effectiveBasis(idx.costBasis, hasSubscriptionPrices(snapshot)),
                )}
                anchor={anchorOf(title)}
                ranked={costRanked}
                mode={paretoMode}
                labs={snapshot.labs}
                height={440}
                view={paretoView}
                onView={setParetoView}
                title={<Heading {...head} className="text-[21px] sm:text-[24px]" />}
                actions={(bars) => (
                  <ChartSettings
                    {...settings.cost(bars, { view: paretoView, onView: setParetoView })}
                    anchor={anchorOf(title)}
                  />
                )}
              />
            )}
          </WithView>
        </section>
      );
    return (
      <section className="chart-panel min-w-0">
        <WithView
          id={`speed-${s.id}`}
          owner={s.view}
          onOwner={editing ? (view) => patchSection(s.id, { view }) : undefined}
        >
          {(speedView, setSpeedView) => (
            <SpeedChart
              onView={setSpeedView}
              anchor={anchorOf(title)}
              pts={pickPoints(speedChart, speedRanked, paretoMode)}
              labs={snapshot.labs}
              view={speedView}
              title={
                <div className="flex items-center gap-1.5 min-w-0">
                  <Heading {...head} className="text-[21px] sm:text-[24px]" />
                  {speedTierLegend(speedRanked, "speed") && (
                    <ChartMethod name="output speed">
                      <span>{speedTierLegend(speedRanked, "speed")}</span>
                    </ChartMethod>
                  )}
                </div>
              }
              actions={
                <ChartSettings
                  {...settings.chart}
                  {...settings.points}
                  speedTiers={settings.speedTiers}
                  anchor={anchorOf(title)}
                  label="Speed"
                  view={speedView}
                  onView={setSpeedView}
                />
              }
            />
          )}
        </WithView>
      </section>
    );
  };
  return (
    <HighlightContext.Provider value={highlight}>
      <ScoreAxisContext.Provider value={indexScoreAxis(idx)}>{draw()}</ScoreAxisContext.Provider>
    </HighlightContext.Provider>
  );
}

/** Per-section chart view: the owner's default for visitors, edited in place while the owner edits. */
function WithView({
  id,
  owner,
  onOwner,
  children,
}: {
  id: string;
  owner?: OwnerView;
  onOwner?: (v: OwnerView) => void;
  children: (view: ScatterView, setView: (v: ScatterView) => void) => ReactNode;
}) {
  const [view, setView] = useScatterView(
    `page-${id}`,
    "scatter",
    true,
    owner,
    onOwner ? (v) => onOwner(toOwnerView(v)) : undefined,
  );
  return <>{children(view, setView)}</>;
}

/**
 * A section while the owner edits. It draws again only when the section itself or `draw` changes, so typing a name or a bio leaves the
 * charts alone. A new title reaches the field at once (SectionTitle) and the drawing (chart link, export name) a moment later, without
 * holding up the next key.
 */
export function EditedSection({ section, draw }: { section: Section; draw: (s: Section) => ReactNode }) {
  const title = useDeferredValue(section.title);
  return <KeptSection section={title === section.title ? section : { ...section, title }} draw={draw} />;
}
const KeptSection = memo(
  function KeptSection({ section, draw }: { section: Section; draw: (s: Section) => ReactNode }) {
    return draw(section) ?? <p className="cap py-6">Nothing to show for this section yet.</p>;
  },
  (a, b) =>
    a.draw === b.draw &&
    [...new Set([...Object.keys(a.section), ...Object.keys(b.section)] as (keyof Section)[])].every((k) =>
      Object.is(a.section[k], b.section[k]),
    ),
);
