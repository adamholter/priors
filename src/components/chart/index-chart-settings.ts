import type { ComponentProps } from "react";
import { freeTierSettings } from "@/data/free-tier";
import { speedTierSettings } from "@/data/speed-tiers";
import { effectiveBasis, planReadingSettings } from "@/data/subscription";
import { hasSubscriptionPrices, taskMetricOptions } from "@/data/task-metrics";
import type { Snapshot } from "@/data/types";
import { chartVariantMode, DEFAULT_EFFORTS, EFFORT_CHOICES, type IndexConfig, type IndexResult } from "@/engine";
import { indexNotes } from "@/lib/mix-efforts";
import { hiddenIds, SHOW_ALL, toggleVisibility, type Vis } from "@/lib/model-visibility";
import { planResetsProps } from "@/lib/plan-resets-pref";
import { planPicker } from "@/lib/subscription-plans-pref";
import type { ChartSettings } from "./ChartSettings";
import type { HighlightModel } from "./highlight";
import type { ParetoSettings } from "./ParetoChart";

type SettingsProps = ComponentProps<typeof ChartSettings>;
/** Changes an index. It is given the index as it is now, so two controls used before the next paint both count. */
export type EditIndex = (change: (now: IndexConfig) => Partial<IndexConfig>) => void;

/**
 * What every chart's settings menu needs to show and change an index. The data page, published pages and benchmark pages all build their
 * menus from this, so a new setting is added here once.
 */
export function indexChartSettings({
  snapshot,
  config,
  result,
  models,
  edit,
  editModels = edit,
  plansPref,
  resetsOn,
}: {
  snapshot: Snapshot;
  config: IndexConfig;
  result: IndexResult;
  /** From `pickerModels`. */
  models: HighlightModel[];
  edit: EditIndex;
  /** How model visibility changes, where that is not the same as any other edit (the data page draws it as a transition). */
  editModels?: EditIndex;
  plansPref: Record<string, string>;
  resetsOn: boolean;
}) {
  const ids = models.map((m) => m.id),
    excluded = hiddenIds(config, ids, result.autoHidden);
  const patch = (change: Partial<IndexConfig>) => edit(() => change);
  const show = (visibility: Vis) => editModels(() => visibility);

  const modelPicker = {
    indexNotes: () => indexNotes(result, snapshot.benchmarks),
    models,
    excluded,
    onToggleModel: (id: string) => editModels((now) => toggleVisibility(now, id, ids, result.autoHidden)),
    onShowAllModels: () => show(SHOW_ALL),
    onHideAllModels: () => show({ excludeModels: ids, onlyModels: undefined }),
    onShowOnly: (only: string[]) =>
      show({ excludeModels: ids.filter((id) => !only.includes(id)), onlyModels: undefined }),
  };
  const released = {
    releasedAfter: config.releasedAfter,
    onChangeReleased: (releasedAfter: string) => patch({ releasedAfter }),
  };
  const efforts = {
    value: config.efforts ?? DEFAULT_EFFORTS,
    onChange: (next: string[]) => patch({ efforts: next }),
  };
  /** Every metric chart: which models, efforts and releases it draws. */
  const chart = { ...released, efforts, ...modelPicker };
  const speedTiers = speedTierSettings(snapshot, config.speedTiers, (next) => patch({ speedTiers: next }));
  /** Cost, time and speed charts beside their own view: one point per effort, or each model's best. */
  const points = {
    mode: chartVariantMode(config, "pareto"),
    onChange: (paretoVariants: "all" | "best") => patch({ paretoVariants }),
  };

  return {
    excluded,
    chart,
    speedTiers,
    points,
    /** A chart's "Hide model" and its Undo set the same list the model picker does. */
    setModelHidden: (id: string, hide: boolean) => {
      if (excluded.has(id) !== hide) modelPicker.onToggleModel(id);
    },
    /** The leaderboard. `columns` off leaves out the switch for its cost and time columns. */
    ranking: (columns = true): SettingsProps => ({
      label: "Ranking",
      taskColumns: columns
        ? { value: !!config.taskColumns, onChange: (on) => patch({ taskColumns: on || undefined }) }
        : undefined,
      mode: chartVariantMode(config, "ranking"),
      onChange: (rankingVariants) => patch({ rankingVariants }),
      ...released,
      ...modelPicker,
      efforts: {
        value: config.rankingEfforts ?? [...EFFORT_CHOICES],
        onChange: (rankingEfforts) => patch({ rankingEfforts }),
        withMode: true,
      },
    }),
    /** The cost chart. As bars it picks its own models and may plot a formula (`own`). */
    cost: (own: ParetoSettings | undefined, view: Pick<SettingsProps, "view" | "onView">): SettingsProps => ({
      anchor: "cost",
      label: "Pareto",
      defaultScale: "log",
      dataSource: {
        value: result.costSource,
        options: () => taskMetricOptions(snapshot, "cost"),
        onChange: (costSource) => patch({ costSource }),
      },
      pricing: () => ({
        freeTiers: freeTierSettings(snapshot, config.freeTiers, (freeTiers) => patch({ freeTiers })),
        planReading: planReadingSettings(snapshot, config.planReading, (planReading) => patch({ planReading })),
        costBasis: hasSubscriptionPrices(snapshot)
          ? {
              value: effectiveBasis(config.costBasis),
              onChange: (basis) => patch({ costBasis: basis === "subscription" ? undefined : basis }),
            }
          : undefined,
        planResets: planResetsProps(snapshot, config, resetsOn, patch),
        subscriptionPlans: planPicker(snapshot, config, plansPref, (subscriptionPlans) => patch({ subscriptionPlans })),
      }),
      speedTiers,
      ...points,
      ...view,
      ...chart,
      ...own,
    }),
  };
}
export type IndexChartSettings = ReturnType<typeof indexChartSettings>;
