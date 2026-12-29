import { effectiveBasis } from "@/data/subscription";
import {
  costSourceOf,
  hasSubscriptionPrices,
  TASK_METRIC_SOURCES,
  taskMetricData,
  timeSourceOf,
} from "@/data/task-metrics";
import type { Snapshot } from "@/data/types";
import type { IndexConfig, RankedVariant } from "@/engine";

/** The leaderboard's optional cost per task and time per task columns: what each row shows, and where the numbers come from. */
export interface TaskColumns {
  heads: [string, string];
  of: (r: RankedVariant) => [cost: string, time: string];
  seconds: (r: RankedVariant) => number | undefined;
  /** One line under the list, and on its image. */ note: string;
}

export const TASK_HEADS: [string, string] = ["$/task", "Time"];
export const taskCost = (v?: number) =>
  v == null || !(v >= 0)
    ? "–"
    : v === 0
      ? "free"
      : `$${v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(2) : v.toFixed(3)}`;
export const taskTime = (s?: number) =>
  s == null || !(s > 0)
    ? "–"
    : s < 59.5
      ? `${Math.max(1, Math.round(s))}s`
      : s < 3570
        ? `${(s / 60).toFixed(s < 597 ? 1 : 0)}m`
        : `${(s / 3600).toFixed(1)}h`;

/** The name a task-metric source goes by in a short note. */
export const taskSourceName = (source: string) =>
  (TASK_METRIC_SOURCES.find((s) => s.id === source)?.name ?? source).replace(" (real use)", "");

/**
 * Cost is the row's own (`costUsd`, at the index's cost source and pricing); time is read from `time`, a task-metric source or a
 * benchmark id, for the same model at the same effort. A row whose effort has no measurement shows a dash rather than borrowing
 * another effort's.
 */
export function rankingTask(
  snapshot: Snapshot,
  o: { time: string; timeName: string; costName: string; subscription: boolean; showEffort: boolean },
): TaskColumns {
  const times = taskMetricData(snapshot, o.time, "time");
  const seconds = (r: RankedVariant) => times.get(r.variant.id)?.value;
  const sources = o.costName === o.timeName ? o.costName : `cost ${o.costName}, time ${o.timeName}`;
  return {
    heads: TASK_HEADS,
    seconds,
    of: (r) => [taskCost(r.costUsd), taskTime(seconds(r))],
    note: `Per task at ${o.showEffort ? "each row's" : "best-scoring"} effort · ${sources}${o.subscription ? " · subscription prices" : ""}`,
  };
}

/** The columns an index asks for: its own cost and time sources, as its cost and time charts read them. */
export function indexTask(
  snapshot: Snapshot,
  config: IndexConfig,
  showEffort: boolean,
  rows?: readonly RankedVariant[],
): TaskColumns | undefined {
  if (!config.taskColumns) return undefined;
  const time = timeSourceOf(snapshot, config.timeSource, rows);
  return rankingTask(snapshot, {
    time,
    timeName: taskSourceName(time),
    costName: taskSourceName(costSourceOf(config.costSource)),
    subscription: effectiveBasis(config.costBasis, hasSubscriptionPrices(snapshot)) === "subscription",
    showEffort,
  });
}
