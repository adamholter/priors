import { EFFORT_ORDER, type Benchmark, type BenchmarkCategory, type Effort } from "../../data/types";
import { categoryOrder } from "../../data/categories";
import type { BenchValue, IndexResult, RankedVariant } from "@/engine";
import { formatBenchValue } from "@/lib/benchmark-format";

type IndexBenchmarks = IndexResult["benchmarks"];

/** Radar needs at least three spokes to enclose an area. */
export const RADAR_MIN_AXES = 3;

/**
 * How a benchmark value maps to radius.
 * - field: from a margin below the lowest model drawn (`zoomAxes`) to the best ranked model on that benchmark, so the
 *   models on the chart spread across it. With no models named, from the worst ranked model.
 * - score: the engine's 0-100 value as-is (percent benchmarks are raw).
 * - rank: percentile among ranked models on that benchmark.
 */
export type RadarNorm = "field" | "score" | "rank";
const FLOOR = 0.1;

export interface RadarAxis {
  id: string;
  label: string;
  name: string;
  description: string;
  share: number;
  category: BenchmarkCategory;
  unit: Benchmark["unit"];
  min: number;
  max: number;
  median: number;
  /** The line under the name in the hover card, in place of the spoke's share of the index. */
  sub?: string;
}
export interface RadarPoint {
  r: number | null;
  value?: number;
  raw?: number;
  estimated: boolean;
  estimateRange?: [number, number];
}
/** One of a model's other efforts, drawn as a fill inside its best effort's outline. */
export interface RadarLayer {
  effort: Effort;
  points: RadarPoint[];
}
export interface RadarModel {
  id: string;
  name: string;
  labId: string;
  score: number;
  rank: number;
  points: RadarPoint[];
  layers?: RadarLayer[];
  /** The effort `points` are at, when the model's other efforts are drawn as layers. */
  effort?: Effort;
}

/** Spokes in category order so related benchmarks sit next to each other. */
export function radarAxes(benchmarks: IndexBenchmarks, rows: RankedVariant[]): RadarAxis[] {
  return benchmarks
    .map(({ benchmark, share }) => {
      const values = rows
        .map((r) => r.values.find((v) => v.benchmarkId === benchmark.id)?.value)
        .filter((v): v is number => v != null)
        .sort((a, b) => a - b);
      return {
        id: benchmark.id,
        name: benchmark.name,
        description: benchmark.description,
        label: benchmark.shortName ?? benchmark.name,
        share,
        category: benchmark.category,
        unit: benchmark.unit,
        min: values[0] ?? 0,
        max: values.at(-1) ?? 100,
        median: values.length ? values[Math.floor(values.length / 2)] : 50,
      };
    })
    .sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || b.share - a.share);
}

/** How far below the lowest drawn model a spoke starts, as a share of the distance from that model to the best. */
const ZOOM_MARGIN = 0.3;

/**
 * Each spoke's bottom moved up to just below the lowest of the models drawn, so they are told apart
 * instead of crowding the rim when the field's worst model is far below them all. The top stays the
 * best ranked model. A spoke where the drawn models are all the best keeps the field's bottom.
 */
export function zoomAxes(axes: RadarAxis[], rows: RankedVariant[], shown: string[]): RadarAxis[] {
  const drawn = rows.filter((r) => shown.includes(r.model.id));
  return axes.map((a) => {
    const values = drawn
      .map((r) => r.values.find((v) => v.benchmarkId === a.id)?.value)
      .filter((v): v is number => v != null);
    const low = Math.min(...values);
    return values.length && low < a.max ? { ...a, min: Math.max(a.min, low - ZOOM_MARGIN * (a.max - low)) } : a;
  });
}

export function normalize(value: number, axis: RadarAxis, norm: RadarNorm, pool: number[]): number {
  if (norm === "score") return Math.max(0, Math.min(1, value / 100));
  // A model below a zoomed spoke's bottom (the field median often is) sits at the center.
  if (norm === "field")
    return axis.max === axis.min ? 1 : Math.max(0, FLOOR + ((1 - FLOOR) * (value - axis.min)) / (axis.max - axis.min));
  const below = pool.filter((v) => v < value).length,
    ties = pool.filter((v) => v === value).length;
  // A value outside the pool (another effort's layer) ranks between its neighbors, and past either end it stays on the chart.
  return (
    FLOOR + (1 - FLOOR) * (pool.length > 1 ? Math.max(0, Math.min(1, (below + (ties - 1) / 2) / (pool.length - 1))) : 1)
  );
}

/** `field`: the rows that set each spoke's percentile pool (the ranked models, when `rows` are another effort's layers). */
export function radarModels(
  rows: RankedVariant[],
  axes: RadarAxis[],
  norm: RadarNorm,
  field: RankedVariant[] = rows,
): RadarModel[] {
  const pools = new Map(
    axes.map((a) => [
      a.id,
      field.map((r) => r.values.find((v) => v.benchmarkId === a.id)?.value).filter((v): v is number => v != null),
    ]),
  );
  return rows.map((r) => ({
    id: r.model.id,
    name: r.model.name,
    labId: r.model.labId,
    score: r.score,
    rank: r.rank,
    points: axes.map((a) => {
      const v = r.values.find((x) => x.benchmarkId === a.id);
      if (!v) return { r: null, estimated: false };
      return {
        r: normalize(v.value, a, norm, pools.get(a.id)!),
        value: v.value,
        raw: v.raw,
        estimated: v.estimated,
        estimateRange: v.estimateRange,
      };
    }),
  }));
}

export function medianPoints(rows: RankedVariant[], axes: RadarAxis[], norm: RadarNorm): RadarPoint[] {
  return axes.map((a) => {
    const pool = rows
      .map((r) => r.values.find((v) => v.benchmarkId === a.id)?.value)
      .filter((v): v is number => v != null);
    return { r: normalize(a.median, a, norm, pool), value: a.median, estimated: false };
  });
}

/** Whether the field median has a shape to draw and name: on the Range scale it can sit below the start of every spoke. */
export const medianShows = (median: RadarPoint[]) => median.some((p) => (p.r ?? 0) > 0.03);

/** Where the rings sit. Percentiles start at the floor, so their rings are at the captioned percentiles' own radii. */
export const ringRadii = (norm: RadarNorm) =>
  [0.25, 0.5, 0.75, 1].map((p) => (norm === "rank" ? FLOOR + (1 - FLOOR) * p : p));

/** Ring captions, outermost last. None against the field, where the outer ring is simply the best. */
export function ringLabels(norm: RadarNorm): string[] {
  return norm === "score" ? ["25", "50", "75", "100"] : norm === "rank" ? ["p25", "p50", "p75", "top"] : [];
}

/** A peer estimate is a 0 to 100 score with no figure in the benchmark's own unit; only a percent board's scores are that already. */
export const inOwnUnit = (p: RadarPoint, axis: Pick<RadarAxis, "unit">) => p.raw != null || axis.unit === "percent";

export function formatValue(p: RadarPoint, axis: RadarAxis): string {
  if (p.value == null) return "no data";
  if (!inOwnUnit(p, axis)) return `${p.value.toFixed(0)}/100`;
  const raw = p.raw ?? p.value;
  if (axis.unit === "percent") return `${raw.toFixed(1)}%`;
  if (axis.unit === "usd") return formatBenchValue(axis, raw);
  if (axis.unit === "seconds") return `${raw.toFixed(raw < 10 ? 1 : 0)}s`;
  return Math.abs(raw) >= 100 ? raw.toFixed(0) : raw.toFixed(1);
}

/**
 * Sources publish the same model under their own configuration (`model@max~aa-…`, `model@max~vals-…`),
 * and the engine keeps those as separate variants, so the ranked one can lack a benchmark another
 * source measured. Fill each gap from the same model's other variants (`siblings`, e.g. a
 * strictness-0 run): same effort counts as measured; another effort is marked estimated.
 * Equally good variants go to the first in `siblings`; `onTie` hears of each such gap, the only case where their order matters.
 */
export function fillFromSiblings(
  rows: RankedVariant[],
  siblings: RankedVariant[],
  benchmarkIds: string[],
  onTie?: () => void,
): RankedVariant[] {
  const byModel = new Map<string, RankedVariant[]>();
  for (const s of siblings) byModel.set(s.model.id, [...(byModel.get(s.model.id) ?? []), s]);
  const effortAt = (r: RankedVariant) => EFFORT_ORDER.indexOf(r.variant.effort as (typeof EFFORT_ORDER)[number]);
  return rows.map((row) => {
    const missing = benchmarkIds.filter((id) => !row.values.some((v) => v.benchmarkId === id));
    if (!missing.length) return row;
    const target = effortAt(row);
    const pool = (byModel.get(row.model.id) ?? []).filter((s) => s.variant.id !== row.variant.id);
    const filled: BenchValue[] = [];
    for (const id of missing) {
      // Nearest effort first; at equal distance a direct measurement beats an effort-substituted one.
      const order = (a: { sib: RankedVariant; v: BenchValue }, b: typeof a) =>
        Math.abs(effortAt(a.sib) - target) - Math.abs(effortAt(b.sib) - target) ||
        Number(a.v.estimated) - Number(b.v.estimated);
      const [best, next] = pool
        .flatMap((sib) =>
          sib.values
            .filter((x) => x.benchmarkId === id && (!x.estimated || x.estimateKind === "effort"))
            .map((v) => ({ sib, v })),
        )
        .sort(order);
      if (next && !order(best, next)) onTie?.();
      if (best)
        filled.push({
          ...best.v,
          estimated: best.v.estimated || best.sib.variant.effort !== row.variant.effort,
          sourceVariantId: best.v.sourceVariantId ?? best.sib.variant.id,
        });
    }
    return filled.length ? { ...row, values: [...row.values, ...filled] } : row;
  });
}
