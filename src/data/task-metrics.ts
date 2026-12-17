import { SUBSCRIPTION_BENCHMARK, type CostBasis } from "./subscription";
import { columnsOf, observationsOf } from "./columns";
import { onAaPerformanceV3 } from "./series-breaks";
import type { Observation, Snapshot } from "./types";

export type TaskMetricSource = "aa" | "terminalbench-4" | "deepswe-1.1" | "frontierswe-v2" | "t3-code";
export type TaskMetric = "cost" | "time";
/** The least users behind a published T3 Code time (scripts/scrape/sources/t3-telemetry.ts): low, so every effort of a new model shows. */
export const T3_MIN_USERS = 5;
export const TASK_METRIC_SOURCES: { id: TaskMetricSource; name: string }[] = [
  { id: "aa", name: "Artificial Analysis" },
  { id: "terminalbench-4", name: "Terminal-Bench 4" },
  { id: "deepswe-1.1", name: "DeepSWE 1.1" },
  { id: "frontierswe-v2", name: "FrontierSWE v2" },
  { id: "t3-code", name: "T3 Code (real use)" },
];

export function isTaskMetricSource(value: string): value is TaskMetricSource {
  return TASK_METRIC_SOURCES.some((source) => source.id === value);
}

/** `date` is the snapshot's: older snapshots keep the description of the method they were measured with. */
export function taskMetricDescription(source: TaskMetricSource, metric: TaskMetric, date?: string): string {
  if (source === "terminalbench-4") return metric === "cost"
    ? "Terminal-Bench 4 · average cost per trial, including unsuccessful trials (4.1 re-grades 4.0's trials, so both share them)"
    : "Terminal-Bench 4 · average trial duration, including unsuccessful trials (4.1 re-grades 4.0's trials, so both share them)";
  if (source === "deepswe-1.1") return metric === "cost"
    ? "DeepSWE 1.1 · average cost per task run, mini-swe-agent"
    : "DeepSWE 1.1 · average task-run duration, mini-swe-agent";
  if (source === "t3-code") return metric === "cost"
    ? "T3 Code · API cost of an average turn in real coding sessions, by reasoning effort, its tokens by kind at the model's list price, last 30 days"
    : "T3 Code · average time per completed turn in real coding sessions, by reasoning effort, tool and wait time included, last 30 days. Hover a model for how many users it rests on";
  if (source === "frontierswe-v2") return metric === "cost"
    ? "FrontierSWE v2 · average cost per trial, Proximus, five trials per task"
    : "FrontierSWE v2 · average trial duration, Proximus, 20-hour budget";
  return metric === "cost"
    ? "Artificial Analysis · measured task costs, weighted by your mix when available"
    : onAaPerformanceV3(date)
      ? "Artificial Analysis · computed, not timed: output tokens per Intelligence Index task divided by output speed, without tool time. Method changed Nov 4, 2026"
      : "Artificial Analysis · estimated decode time per Intelligence Index task, excluding first-token wait and overhead";
}

/** Cost chart caption: the measurement, then how it is priced when not at API list prices. */
export function costDescription(source: TaskMetricSource, basis: CostBasis = "api"): string {
  const measured = taskMetricDescription(source, "cost");
  return basis === "subscription" ? `${measured}, then priced by subscription where plan data exists (SemiAnalysis and Real API Pricing, full allowance used)` : measured;
}

/** The subscription view needs the plan-price source, which older snapshots predate. */
export const hasSubscriptionPrices = (snapshot: Snapshot) => snapshot.benchmarks.some((b) => b.id === SUBSCRIPTION_BENCHMARK);

/** Measurements only. Match the same model, effort and configuration, including legacy aliases. */
/** `source` is a task-metric source, or any benchmark id whose observations carry their own `costUsd` / `durationSec`. */
/**
 * The task-metric source "terminalbench-4" (the id saved links and Convex carry) reads tbench.ai's current 4.x board: 4.1
 * re-grades 4.0's trials, so cost and duration per trial are the same. Snapshots from before 4.1 read 4.0.
 */
const tbBoard = (snapshot: Snapshot) => snapshot.benchmarks.some((b) => b.id === "terminalbench-4.1") ? "terminalbench-4.1" : "terminalbench-4";

/**
 * T3 Code's per-effort rows from its ClickHouse telemetry (`t3-turn-time`) for time, and for cost where those rows were priced
 * (`costUsd`, scripts/scrape/t3-costs.ts); otherwise Slopalytics' model-level usage rows, as older snapshots have.
 */
function t3Benchmark(snapshot: Snapshot, metric: TaskMetric): string {
  if (!snapshot.benchmarks.some((b) => b.id === "t3-turn-time")) return "t3-usage-share";
  return metric === "time" || snapshot.observations.some((o) => o.benchmarkId === "t3-turn-time" && o.costUsd != null) ? "t3-turn-time" : "t3-usage-share";
}

export function taskMetricData(snapshot: Snapshot, source: string, metric: TaskMetric) {
  const benchmarkId = source === "terminalbench-4" ? tbBoard(snapshot) : source === "t3-code" ? t3Benchmark(snapshot, metric) : source !== "aa" ? source : metric === "cost" ? "aa-cost-per-task-index"
    : snapshot.benchmarks.filter((b) => b.id.startsWith("aa-intelligence-index")).sort((a, b) => b.id.localeCompare(a.id))[0]?.id;
  const rows = new Map<string, { value: number; observation: Observation }>();
  for (const o of benchmarkId === undefined ? [] : observationsOf(snapshot, benchmarkId)) {
    if (o.details?.priorsEstimate) continue;
    const value = source !== "aa" ? (metric === "cost" ? o.costUsd : o.durationSec)
      : metric === "cost" ? o.value : o.details?.estimatedDecodeSecondsPerTask;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    // Scraper order selects the published best-scoring harness when several share an identity.
    if (!rows.has(o.variantId)) rows.set(o.variantId, { value, observation: o });
  }
  const { aliases, modelOf } = columnsOf(snapshot);
  return {
    get modelCount() { return new Set([...rows.keys()].map((id) => modelOf.get(id)).filter(Boolean)).size; },
    get: (variantId: string) => rows.get(aliases.get(variantId) ?? variantId),
  };
}

/**
 * Time per task defaults to T3 Code's real use, where the snapshot has it (older snapshots fall back to Artificial
 * Analysis' computed time). An explicit choice, including "aa", is kept in the index and its links (`timesrc=aa`).
 */
const defaultTime = new WeakMap<Snapshot, TaskMetricSource>();
export function defaultTimeSource(snapshot: Snapshot): TaskMetricSource {
  let s = defaultTime.get(snapshot);
  if (!s) defaultTime.set(snapshot, s = taskMetricData(snapshot, "t3-code", "time").modelCount >= 5 ? "t3-code" : "aa");
  return s;
}
export const timeSourceOf = (snapshot: Snapshot, chosen?: TaskMetricSource, rows?: readonly ViewRow[]): TaskMetricSource => chosen ?? viewDefault(snapshot, "time", defaultTimeSource(snapshot), rows);

/** A ranked row: what `rows` passes to the source resolvers. */
type ViewRow = { variant: { id: string } };
/**
 * With no source chosen, a view the snapshot-wide default barely covers (fewer than half as many of its rows as Artificial Analysis) reads AA.
 * T3 Code files a row with no recorded effort under `@default`, which never matches an effort the view ranks, so a lineup of such models
 * would otherwise draw nothing. The home page keeps T3 Code. An explicit pick always stands.
 */
function viewDefault(snapshot: Snapshot, metric: TaskMetric, fallback: TaskMetricSource, rows?: readonly ViewRow[]): TaskMetricSource {
  if (!rows?.length || fallback === "aa") return fallback;
  const covered = (source: TaskMetricSource) => { const d = taskMetricData(snapshot, source, metric); return rows.reduce((n, r) => n + (d.get(r.variant.id) ? 1 : 0), 0); };
  return covered(fallback) * 2 < covered("aa") ? "aa" : fallback;
}

/**
 * Cost per task defaults to T3 Code's real use too, once its per-effort costs are in the snapshot (T3's ClickHouse rows, priced at
 * list price); older snapshots keep Artificial Analysis. An explicit choice, including "aa", is kept in the index and its links
 * (`costsrc=aa`).
 */
const defaultCost = new WeakMap<Snapshot, TaskMetricSource>();
export function defaultCostSource(snapshot: Snapshot): TaskMetricSource {
  let s = defaultCost.get(snapshot);
  if (!s) defaultCost.set(snapshot, s = snapshot.observations.some((o) => o.benchmarkId === "t3-turn-time" && o.costUsd != null) && taskMetricData(snapshot, "t3-code", "cost").modelCount >= 5 ? "t3-code" : "aa");
  return s;
}
export const costSourceOf = (snapshot: Snapshot, chosen?: TaskMetricSource, rows?: readonly ViewRow[]): TaskMetricSource => chosen ?? viewDefault(snapshot, "cost", defaultCostSource(snapshot), rows);

export function taskMetricOptions(snapshot: Snapshot, metric: TaskMetric) {
  return TASK_METRIC_SOURCES.map((source) => ({ ...source, modelCount: taskMetricData(snapshot, source.id, metric).modelCount }));
}
