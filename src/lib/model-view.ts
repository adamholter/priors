import { taskMetricDescription, timeSourceOf } from "@/data/task-metrics";
import {
  computeIndex,
  defaultConfig,
  scoreBarBase,
  type IndexConfig,
  type IndexResult,
  type RankedVariant,
} from "@/engine";
import { hasSingularity } from "@/data/singularity";
import { defaultPriorsMix, singularityMix } from "@/onboarding/defaults";
import { effectiveBasis, tokenPrice, type CostBasis, type TokenPrice } from "@/data/subscription";
import { hasSubscriptionPrices } from "@/data/task-metrics";
import type { Benchmark, Snapshot } from "@/data/types";
import { freeFloor, metricPanels } from "@/lib/metrics";
import { encodeIndices, prettyQuery } from "@/lib/url";
import { mergeImports } from "@/lib/import-merge";
import { otherNames } from "@/lib/compare-chooser";
import { categoriesOf, categoryBlurb, categoryName, categoryOrder } from "@/data/categories";
import { radarModelsFor, radarRows } from "@/components/chart/radar-view";
import type { RadarAxis, RadarModel, RadarPoint } from "@/components/chart/radar-data";
import type { RankingOption } from "@/lib/model-ranking-param";
import { whyUnranked } from "@/lib/model-ranks";
import type { Unranked } from "@/lib/model-rank-text";

/**
 * Everything a model page shows, as data. The server builds it for the standard rankings and sends it with the page,
 * so a model page draws without the calculation dataset; the browser builds the same thing from that dataset only
 * when a visitor's own ranking or pricing choice asks for something else (`ModelLoader`).
 */
export interface ModelView {
  model: { id: string; name: string; releaseDate?: string; openWeights?: boolean };
  lab?: { id: string; name: string; color?: string };
  labColors: Record<string, string | undefined>;
  builderHref: string;
  measured: number;
  /** This model's efforts, best first. Empty when this ranking does not rank it. */
  mine: {
    id: string;
    effort: string;
    score: number;
    rank: number;
    measuredShare: number;
    /** Priors worked the score out from this effort's own benchmarks: the index publishes one score per model. */ estimated?: true;
  }[];
  /** Variants and models in this ranking; `place` is among models. */
  total: number;
  models: number;
  place: number;
  /** Who to compare it with: the leader and its nearest neighbours here, best first. Empty when this ranking does not rank it. */
  rivals: { id: string; name: string; labId: string }[];
  /** Too little measured data at the ranking's strictness, so it ranks with estimates. */
  loose: boolean;
  weighted: number;
  /** The score is out of 100 (an open-ended scale, like Epoch's ECI, has no ceiling). */
  outOf100: boolean;
  /** Where a score bar starts and ends: 0 to 100, or on the ECI scale from its base to the ranking's top score. */
  bar: [number, number];
  /** Why this ranking leaves the model out, when it does (`mine` is empty). */
  unranked?: Unranked;
  /** This ranking's benchmarks. */
  field: ViewField;
  /** How many other benchmarks measured this model, and their cards' data when it came along. On a page from the server the (much longer) rest loads when the visitor opens that list. */
  others: number;
  otherField?: ViewField;
  strengths?: {
    name: string;
    axes: RadarAxis[];
    me: RadarModel;
    leader?: RadarModel;
    median: RadarPoint[];
    place: ({ n: number; rank: number } | null)[];
    models: number;
    mixName: string;
  };
  /** Where the model stands in each category, over every current benchmark that measured it, not only this ranking's. */
  domains?: ModelDomains;
  /** Its best and worst places: on this ranking's benchmarks when at least six place it, else on every current benchmark with a real field. */
  ends: { best: EndBench[]; worst: EndBench[] };
  /** What the benchmark cards' cost per task is priced at: a subscriber's plan (models without one at API price), or API list price. */
  costBasis: CostBasis;
  cost: {
    rows: CostRow[];
    floor: number;
    hasFree: boolean;
    models: number;
    token?: TokenPrice;
    timeNote?: string;
    apiDefaultEffort?: string;
    /** Set when the ranking's own cost source has no cost for this model, so its costs are Artificial Analysis'. */ fallback?: "aa";
  };
}
/** One spoke per category the model has at least two benchmarks in. `rows[i]` is its place among the ranking's models with as much in that category. */
export interface ModelDomains {
  axes: RadarAxis[];
  me: RadarPoint[];
  leader?: { id: string; name: string; labId: string; points: RadarPoint[] };
  median: RadarPoint[];
  rows: { n: number; rank: number; of: number }[];
  models: number;
}
export interface ViewField {
  benchmarks: ViewBenchmark[];
  /** Every variant the benchmark rows name. */
  variants: { id: string; modelId: string; effort: string; cost?: number }[];
  names: Record<string, string>;
}
/** One benchmark's place for this model, at its best setting: `place` runs from 1 (first of the models measured) to 0 (last). */
export interface EndBench extends Pick<Benchmark, "id" | "name" | "unit"> {
  value: number;
  rank: number;
  of: number;
  place: number;
  /** The effort that got the result, when it is a lower one than the ranking scores the model at. */ effort?: string;
}
export interface ViewBenchmark extends Pick<
  Benchmark,
  "id" | "name" | "category" | "unit" | "higherIsBetter" | "effortBasis"
> {
  /** An older version, a sub-board or a board its publisher stopped updating. */
  old?: true;
  /** Every category it sits in, main one first, when there is more than one. */
  categories?: Benchmark["category"][];
  /** Results, best first: an index into `variants` and the score. */
  v: number[];
  value: number[];
}
export interface CostRow {
  id: string;
  modelId: string;
  name: string;
  effort: string;
  score: number;
  /** As in `mine`. */ estimated?: true;
  costUsd?: number;
  speed?: number;
  tpt?: number;
  latency?: number;
  tokens?: number;
}

/** One result of a benchmark, as its card draws it. */
export interface BenchRow {
  variantId: string;
  modelId: string;
  effort: string;
  value: number;
  cost?: number;
  rank: number;
}
export function benchRows(view: Pick<ViewField, "variants">, b: Pick<ViewBenchmark, "v" | "value">): BenchRow[] {
  return b.v.map((v, i) => {
    const x = view.variants[v];
    return { variantId: x.id, modelId: x.modelId, effort: x.effort, value: b.value[i], cost: x.cost, rank: i + 1 };
  });
}

interface Shared {
  result: IndexResult;
  perBench: Map<string, BenchRow[]>;
  standing?: Standing;
  loose?: IndexResult;
  aa?: {
    strict?: [IndexResult, ReturnType<typeof panelValues>];
    loose?: [IndexResult, ReturnType<typeof panelValues>];
  };
  panels?: ReturnType<typeof panelValues>;
  loosePanels?: ReturnType<typeof panelValues>;
  radar?: ReturnType<typeof radarModelsFor>;
  options?: CompareOption[];
  rows?: { byVariant: Map<string, RankedVariant>; byModel: Map<string, RankedVariant> };
}
const shared = new WeakMap<Snapshot, Map<string, Shared>>();
/** Rankings kept per snapshot. A model no standard ranking places has one of its own, so without a limit a crawler's walk over the model pages kept hundreds. */
const MAX_FIELDS = 32;
/** The value under `key`, made when missing. Only the `max` most recently used stay. */
function kept<T>(map: Map<string, T>, key: string, max: number, make: () => T): T {
  const value = map.has(key) ? map.get(key)! : make();
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value!);
  return value;
}

const tables = new WeakMap<Snapshot, Map<string, Map<string, BenchRow[]>>>();
/** Every benchmark's results, best first, one per variant with its cost. The same on every ranking, so rankings share it. */
function benchTable(snapshot: Snapshot, costConfig: IndexConfig): Map<string, BenchRow[]> {
  return kept(
    tables.get(snapshot) ?? tables.set(snapshot, new Map()).get(snapshot)!,
    JSON.stringify(costConfig),
    4,
    () => {
      // Cost per task is measured per variant; the full-pool "all time" index supplies it for every variant.
      const costs = new Map<string, number>();
      for (const x of computeIndex(snapshot, { ...costConfig, variants: "all", releasedAfter: "", strictness: 0 })
        .ranked)
        if (x.costUsd) {
          costs.set(x.variant.id, x.costUsd);
          const base = x.variant.id.split("~")[0];
          if (!costs.has(base)) costs.set(base, x.costUsd);
        }
      const variants = new Map(snapshot.variants.map((v) => [v.id, v]));
      const benchmarks = new Map(snapshot.benchmarks.map((b) => [b.id, b]));
      const perBench = new Map<string, BenchRow[]>(),
        byVariant = new Map<string, Map<string, BenchRow>>();
      for (const o of snapshot.observations) {
        const base = o.variantId.split("~")[0],
          v = variants.get(o.variantId) ?? variants.get(base);
        const list = perBench.get(o.benchmarkId) ?? perBench.set(o.benchmarkId, []).get(o.benchmarkId)!;
        const seen = byVariant.get(o.benchmarkId) ?? byVariant.set(o.benchmarkId, new Map()).get(o.benchmarkId)!;
        const prev = seen.get(base);
        if (prev) {
          if (benchmarks.get(o.benchmarkId)?.higherIsBetter === false ? o.value < prev.value : o.value > prev.value)
            prev.value = o.value;
          continue;
        }
        const row: BenchRow = {
          variantId: base,
          modelId: v?.modelId ?? base.split("@")[0],
          effort: v?.effort ?? "default",
          value: o.value,
          cost: costs.get(base),
          rank: 0,
        };
        list.push(row);
        seen.set(base, row);
      }
      for (const [id, list] of perBench) {
        const b = benchmarks.get(id);
        list
          .sort((a, c) => (b?.higherIsBetter === false ? a.value - c.value : c.value - a.value))
          .forEach((r, i) => {
            r.rank = i + 1;
          });
      }
      return perBench;
    },
  );
}

/** What every model page on one ranking has in common. A snapshot is immutable, so it is worked out once per snapshot and goes away with it. */
function field(snapshot: Snapshot, mix: IndexConfig, costConfig: IndexConfig): Shared {
  return kept(
    shared.get(snapshot) ?? shared.set(snapshot, new Map()).get(snapshot)!,
    JSON.stringify([mix, costConfig]),
    MAX_FIELDS,
    () => ({ result: computeIndex(snapshot, { ...mix, variants: "all" }), perBench: benchTable(snapshot, costConfig) }),
  );
}

function panelValues(snapshot: Snapshot, ranked: RankedVariant[], mix: IndexConfig) {
  const panels = new Map(metricPanels(snapshot, ranked, timeSourceOf(snapshot, mix.timeSource)).map((p) => [p.id, p]));
  const from = (id: string) => {
    const pts = panels.get(id)?.chart?.points(ranked) ?? [];
    const m = new Map(pts.map((p) => [p.r.variant.id, p.raw ?? p.x]));
    return (r: RankedVariant) => m.get(r.variant.id);
  };
  return { tpt: from("tpt"), latency: from("latency"), tokens: from("tokens") };
}

function costSide(
  snapshot: Snapshot,
  modelId: string,
  ranked: RankedVariant[],
  mix: IndexConfig,
  { tpt, latency, tokens }: ReturnType<typeof panelValues>,
): ModelView["cost"] {
  const metrics: ((r: RankedVariant) => number | undefined)[] = [
    (r) => (r.costUsd != null && r.costUsd >= 0 ? r.costUsd : undefined),
    (r) => (r.speed && r.speed > 0 ? r.speed : undefined),
    tpt,
    latency,
    tokens,
  ];
  // Each chart draws one point per other model, its best-scoring effort with that metric, so only those rows travel.
  const taken = metrics.map(() => new Set<string>());
  const rows: CostRow[] = [];
  for (const r of ranked) {
    let keep = r.model.id === modelId;
    metrics.forEach((of, i) => {
      if (of(r) != null && !taken[i].has(r.model.id)) {
        taken[i].add(r.model.id);
        keep = true;
      }
    });
    if (keep)
      rows.push({
        id: r.variant.id,
        modelId: r.model.id,
        name: r.model.name,
        effort: r.variant.effort,
        score: r.score,
        ...(r.effortFit ? { estimated: true as const } : {}),
        costUsd: r.costUsd,
        speed: r.speed,
        tpt: tpt(r),
        latency: latency(r),
        tokens: tokens(r),
      });
  }
  return {
    rows,
    floor: freeFloor(ranked.flatMap((r) => (r.costUsd ? [r.costUsd] : []))),
    hasFree: ranked.some((r) => r.costUsd === 0),
    models: new Set(ranked.map((r) => r.model.id)).size,
    token: tokenPrice(snapshot, modelId, mix.subscriptionPlans),
    timeNote: taskMetricDescription(timeSourceOf(snapshot, mix.timeSource), "time", snapshot.date),
    apiDefaultEffort: snapshot.variants.find(
      (v) => v.modelId === modelId && v.apiDefaultEffort && v.effort !== "default",
    )?.effort,
  };
}

function strengths(
  modelId: string,
  mixName: string,
  { axes, models, median }: ReturnType<typeof radarModelsFor>,
): ModelView["strengths"] {
  const me = models.find((m) => m.id === modelId),
    leader = models[0];
  if (!me || axes.length < 3) return undefined;
  // Place among ranked models on each benchmark (best first). r is normalized so that higher is better, whichever way the benchmark scores.
  const place = axes.map((_, i) => {
    const r = me.points[i].r;
    if (r == null) return null;
    const pool = models.map((m) => m.points[i].r).filter((x): x is number => x != null);
    return { n: pool.length, rank: 1 + pool.filter((x) => x > r).length };
  });
  return { name: me.name, axes, me, leader, median, place, models: models.length, mixName };
}

/** Categories that are not a skill, so a model has no standing in them. */
const NOT_A_DOMAIN = new Set(["cost", "speed", "reliability", "composite", "other"]);
/** A category needs this many benchmarks before one model's average in it means something. */
const DOMAIN_MIN_BENCHMARKS = 2;
/** A benchmark needs this many of the ranking's models before a place on it means something. */
const DOMAIN_MIN_MODELS = 5;
type Standing = Map<string, Map<string, { sum: number; n: number }>>;

/** Benchmarks a newer version has replaced. */
const olderIds = (snapshot: Snapshot) =>
  new Set(
    snapshot.benchmarks.map((b) =>
      b.versionPolicy?.kind === "fresh"
        ? b.versionPolicy.supersedes
        : b.versionPolicy?.kind === "fallback"
          ? b.versionPolicy.fallbackTo
          : undefined,
    ),
  );
const isOld = (b: Benchmark, older: Set<string | undefined>) =>
  !!b.variantOf || !!b.stoppedPublishing || older.has(b.id);

/** Efforts from least to most. A result whose source states no effort is filed under the highest, so only a lower one is worth naming. */
const EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "persistent"];

/** Where this model places on a benchmark among the models measured, each at its best result. `scored` is the effort the ranking scores it at: a best result from a lower one says so. */
export function modelPlace(
  rows: Pick<BenchRow, "modelId" | "value" | "effort">[],
  modelId: string,
  scored?: string,
  basis?: Benchmark["effortBasis"],
): Pick<EndBench, "value" | "rank" | "of" | "place" | "effort"> | undefined {
  const seen = new Set<string>();
  let at = -1,
    value = 0,
    effort = "";
  for (const r of rows)
    if (!seen.has(r.modelId)) {
      if (r.modelId === modelId) {
        at = seen.size;
        value = r.value;
        effort = r.effort;
      }
      seen.add(r.modelId);
    }
  const lower =
    !!scored && !basis && EFFORT_ORDER.includes(effort) && EFFORT_ORDER.indexOf(effort) < EFFORT_ORDER.indexOf(scored);
  return at < 0
    ? undefined
    : {
        value,
        rank: at + 1,
        of: seen.size,
        place: seen.size > 1 ? 1 - at / (seen.size - 1) : 1,
        ...(lower ? { effort } : {}),
      };
}

/** The places to compare a model at `place` with: first place, then the nearest above and below it, three in all. */
export function rivalPlaces(place: number, models: number): number[] {
  if (place < 0) return [];
  const near = [0, place - 1, place + 1, place - 2, place + 2, place + 3].filter(
    (i) => i >= 0 && i < models && i !== place,
  );
  return [...new Set(near)].slice(0, 3).sort((a, b) => a - b);
}

/** Each end of a model's places: shown at most this many. */
const ENDS = 4;
/** A ranking with fewer places than this cannot be split into best and worst, so every current benchmark is used. */
const ENDS_FROM_MIX = 6;
function ends(
  snapshot: Snapshot,
  modelId: string,
  scored: string | undefined,
  inMix: Benchmark[],
  measured: Benchmark[],
  perBench: Map<string, BenchRow[]>,
): ModelView["ends"] {
  const older = olderIds(snapshot);
  const placed = (list: Benchmark[], floor: number) =>
    list.flatMap((b): EndBench[] => {
      const at = modelPlace(perBench.get(b.id) ?? [], modelId, scored, b.effortBasis);
      return at && at.of >= floor ? [{ id: b.id, name: b.name, unit: b.unit, ...at }] : [];
    });
  const mix = placed(inMix, 2);
  const pool =
    mix.length >= ENDS_FROM_MIX
      ? mix
      : placed(
          measured.filter((b) => !isOld(b, older) && categoriesOf(b).some((c) => !NOT_A_DOMAIN.has(c))),
          DOMAIN_MIN_MODELS * 2,
        );
  const sorted = pool.sort((a, b) => b.place - a.place || b.of - a.of || a.name.localeCompare(b.name)),
    k = Math.min(ENDS, Math.ceil(sorted.length / 2));
  return { best: sorted.slice(0, k), worst: sorted.slice(Math.max(k, sorted.length - ENDS)).reverse() };
}

/**
 * Each model's average standing per category. On one benchmark a model's standing is its place among
 * the ranking's models measured there, from 1 (best) to 0 (worst), at its best setting; a category
 * averages that over its current benchmarks (older versions and sub-boards left out). A benchmark in
 * two categories counts in both. `groupsOf` swaps the categories for other groups of benchmarks (the API's topics).
 */
function standing(
  snapshot: Snapshot,
  perBench: Map<string, BenchRow[]>,
  field: Set<string>,
  groupsOf?: (b: Benchmark) => string[],
): Standing {
  const older = olderIds(snapshot);
  const out: Standing = new Map();
  for (const b of snapshot.benchmarks) {
    if (b.proxy || (!groupsOf && isOld(b, older))) continue;
    const cats = groupsOf ? groupsOf(b) : categoriesOf(b).filter((c) => !NOT_A_DOMAIN.has(c));
    if (!cats.length) continue;
    const order: string[] = [],
      seen = new Set<string>();
    for (const r of perBench.get(b.id) ?? [])
      if (field.has(r.modelId) && !seen.has(r.modelId)) {
        seen.add(r.modelId);
        order.push(r.modelId);
      }
    if (order.length < DOMAIN_MIN_MODELS) continue;
    order.forEach((id, i) => {
      const at = 1 - i / (order.length - 1);
      for (const c of cats) {
        const models = out.get(c) ?? out.set(c, new Map()).get(c)!;
        const m = models.get(id) ?? models.set(id, { sum: 0, n: 0 }).get(id)!;
        m.sum += at;
        m.n++;
      }
    });
  }
  return out;
}

function domains(
  modelId: string,
  table: Standing,
  leader: { id: string; name: string; labId: string } | undefined,
  models: number,
): ModelDomains | undefined {
  const point = (score: number | undefined): RadarPoint =>
    score == null ? { r: null, estimated: false } : { r: 0.1 + 0.9 * score, value: score * 100, estimated: false };
  const cats = [...table.keys()]
    .filter((c) => (table.get(c)!.get(modelId)?.n ?? 0) >= DOMAIN_MIN_BENCHMARKS)
    .sort((a, b) => categoryOrder(a) - categoryOrder(b));
  if (cats.length < 3) return undefined;
  const scoreOf = (c: string, id: string) => {
    const m = table.get(c)!.get(id);
    return m && m.n >= DOMAIN_MIN_BENCHMARKS ? m.sum / m.n : undefined;
  };
  const pools = cats.map((c) =>
    [...table.get(c)!.values()]
      .filter((m) => m.n >= DOMAIN_MIN_BENCHMARKS)
      .map((m) => m.sum / m.n)
      .sort((a, b) => a - b),
  );
  const rows = cats.map((c, i) => {
    const mine = scoreOf(c, modelId)!;
    return { n: table.get(c)!.get(modelId)!.n, rank: 1 + pools[i].filter((x) => x > mine).length, of: pools[i].length };
  });
  const axes: RadarAxis[] = cats.map((c, i) => ({
    id: `cat:${c}`,
    label: categoryName(c),
    name: categoryName(c),
    description: `${categoryBlurb(c)}.`,
    share: 0,
    category: c as RadarAxis["category"],
    unit: "percent",
    min: 0,
    max: 100,
    median: pools[i][Math.floor(pools[i].length / 2)] * 100,
    sub: `${rows[i].n} benchmarks measured it`,
  }));
  return {
    axes,
    rows,
    models,
    me: cats.map((c) => point(scoreOf(c, modelId))),
    median: cats.map((_, i) => point(pools[i][Math.floor(pools[i].length / 2)])),
    leader:
      leader && leader.id !== modelId
        ? { ...leader, points: cats.map((c) => point(scoreOf(c, leader.id))) }
        : undefined,
  };
}

/** The benchmarks that measured this model, this ranking's first. */
function measuredIn(snapshot: Snapshot, modelId: string, mix: IndexConfig, perBench: Map<string, BenchRow[]>) {
  const measured = snapshot.benchmarks.filter(
    (b) => !b.proxy && perBench.get(b.id)?.some((r) => r.modelId === modelId),
  );
  const others = measured
    .filter((b) => !((mix.weights[b.id] ?? 0) > 0))
    .sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.name.localeCompare(b.name));
  return { measured, inMix: measured.filter((b) => (mix.weights[b.id] ?? 0) > 0), others };
}

function fieldOf(snapshot: Snapshot, list: Benchmark[], perBench: Map<string, BenchRow[]>): ViewField {
  const variants: ViewField["variants"] = [],
    at = new Map<string, number>(),
    names: ViewField["names"] = {};
  const modelNames = new Map(snapshot.models.map((m) => [m.id, m.name]));
  const older = olderIds(snapshot);
  const benchmarks = list.map((b): ViewBenchmark => {
    const { id, name, category, unit, higherIsBetter, effortBasis } = b,
      rows = perBench.get(id)!;
    return {
      id,
      name,
      category,
      unit,
      higherIsBetter,
      ...(effortBasis ? { effortBasis } : {}),
      ...(isOld(b, older) ? { old: true as const } : {}),
      ...(categoriesOf(b).length > 1 ? { categories: categoriesOf(b) } : {}),
      value: rows.map((r) => r.value),
      v: rows.map((r) => {
        let i = at.get(r.variantId);
        if (i === undefined) {
          i = variants.length;
          at.set(r.variantId, i);
          variants.push({ id: r.variantId, modelId: r.modelId, effort: r.effort, cost: r.cost });
          names[r.modelId] = modelNames.get(r.modelId) ?? r.modelId;
        }
        return i;
      }),
    };
  });
  return { benchmarks, variants, names };
}

/** The rest of a model's benchmarks, for the list a server-drawn page loads when it opens (`/api/models/[id]/field`). */
export function otherField(snapshot: Snapshot, modelId: string, mix: IndexConfig, costConfig: IndexConfig): ViewField {
  const { perBench } = field(snapshot, mix, costConfig);
  return fieldOf(snapshot, measuredIn(snapshot, modelId, mix, perBench).others, perBench);
}

export function modelView(
  snapshot: Snapshot,
  modelId: string,
  mix: IndexConfig,
  costConfig: IndexConfig,
  { inlineOthers = false } = {},
): ModelView {
  const shared = field(snapshot, mix, costConfig),
    { result, perBench } = shared;
  const model = snapshot.models.find((m) => m.id === modelId)!;
  const lab = snapshot.labs.find((l) => l.id === model.labId);
  // Not enough measured data at the mix's strictness: fall back to estimates rather than showing nothing.
  const strict = result.ranked.some((r) => r.model.id === modelId);
  const shown = strict ? result : (shared.loose ??= computeIndex(snapshot, { ...mix, variants: "all", strictness: 0 }));
  const mine = shown.ranked.filter((r) => r.model.id === modelId);
  const seen = new Set<string>();
  const best = shown.ranked.filter((r) => !seen.has(r.model.id) && !!seen.add(r.model.id));
  const { measured, inMix, others } = measuredIn(snapshot, modelId, mix, perBench);
  const radar = () =>
    strict
      ? (shared.radar ??= radarModelsFor(
          radarRows(snapshot, mix, shown.ranked, shown.benchmarks),
          shown.benchmarks,
          "field",
        ))
      : radarModelsFor(radarRows(snapshot, mix, shown.ranked, shown.benchmarks), shown.benchmarks, "field");
  const inField = best.some((r) => r.model.id === modelId),
    fieldIds = () => new Set([...best.map((r) => r.model.id), modelId]);
  const table =
    strict && inField
      ? (shared.standing ??= standing(snapshot, perBench, fieldIds()))
      : standing(snapshot, perBench, fieldIds());
  const first = best[0]?.model,
    place = best.findIndex((r) => r.model.id === modelId),
    barBase = scoreBarBase(shown.ranked[0]);
  const panels = () =>
    strict ? (shared.panels ??= panelValues(snapshot, shown.ranked, mix)) : panelValues(snapshot, shown.ranked, mix);
  return {
    model: {
      id: model.id,
      name: model.name,
      releaseDate: model.releaseDate,
      ...(model.openWeights ? { openWeights: true } : {}),
    },
    lab: lab && { id: lab.id, name: lab.name, color: lab.color },
    labColors: Object.fromEntries(snapshot.labs.map((l) => [l.id, l.color])),
    builderHref: `/builder?${prettyQuery(encodeIndices([mix]))}`,
    measured: measured.length,
    mine: mine.map((r) => ({
      id: r.variant.id,
      effort: r.variant.effort,
      score: r.score,
      rank: shown.ranked.indexOf(r) + 1,
      measuredShare: r.measuredShare,
      ...(r.effortFit ? { estimated: true as const } : {}),
    })),
    total: shown.ranked.length,
    models: best.length,
    place,
    rivals: rivalPlaces(place, best.length).map((i) => {
      const { id, name, labId } = best[i].model;
      return { id, name, labId };
    }),
    loose: !strict,
    weighted: Object.values(mix.weights).filter((w) => w > 0).length,
    outOf100: !barBase,
    bar: [barBase, barBase ? Math.max(barBase + 1, shown.ranked[0].score) : 100],
    unranked: mine.length
      ? undefined
      : whyUnranked(
          mix,
          inMix.map((b) => b.id),
          model.releaseDate,
          snapshot.date,
        ),
    field: fieldOf(snapshot, inMix, perBench),
    others: others.length,
    otherField: inlineOthers ? fieldOf(snapshot, others, perBench) : undefined,
    strengths: mine.length ? strengths(modelId, mix.name, radar()) : undefined,
    domains: domains(modelId, table, first && { id: first.id, name: first.name, labId: first.labId }, best.length),
    ends: ends(snapshot, modelId, mine[0]?.variant.effort, inMix, [...inMix, ...others], perBench),
    costBasis: effectiveBasis(costConfig.costBasis, hasSubscriptionPrices(snapshot)),
    cost: mine.length
      ? costOf()
      : { rows: [], floor: 0, hasFree: false, models: 0, token: tokenPrice(snapshot, modelId, mix.subscriptionPlans) },
  };
  // A model T3 Code has no cost for yet (too new, or too few users) is priced on Artificial Analysis' cost per task instead, against every model AA priced,
  // so its page still shows what it costs on its plan (DeepSeek V4.1 Flash 1214 on OpenCode Go, 2026-12-21). A ranking that names its cost source keeps it.
  function costOf(): ModelView["cost"] {
    const side = costSide(snapshot, modelId, shown.ranked, mix, panels());
    const priced = (rows: CostRow[]) => rows.some((r) => r.modelId === modelId && r.costUsd != null && r.costUsd >= 0);
    if (priced(side.rows) || mix.costSource || shown.costSource === "aa") return side;
    const cache = (shared.aa ??= {}),
      at = strict ? "strict" : "loose";
    const [aa, aaPanels] = (cache[at] ??= (() => {
      const r = computeIndex(snapshot, {
        ...mix,
        variants: "all",
        costSource: "aa",
        ...(strict ? {} : { strictness: 0 }),
      });
      return [r, panelValues(snapshot, r.ranked, mix)];
    })());
    const alt = costSide(snapshot, modelId, aa.ranked, mix, aaPanels);
    return priced(alt.rows) ? { ...alt, fallback: "aa" } : side;
  }
}

export interface CompareSide {
  id: string;
  name: string;
  lab?: { id: string; name: string; color?: string };
  releaseDate?: string;
  rank?: number;
  score?: number;
  effort?: string;
  costUsd?: number;
  tpt?: number;
  speed?: number;
  latency?: number;
  tokens?: number;
}
/** A current benchmark both models took, each at its best setting. A place is the share of the other models measured that it strictly beats: 1 is ahead of all of them, 0 of none. */
export interface CompareBench extends Pick<Benchmark, "id" | "name" | "unit" | "higherIsBetter"> {
  /** Every skill category it sits in, main one first. */ categories: Benchmark["category"][];
  a: number;
  b: number;
  aRank: number;
  bRank: number;
  aPlace: number;
  bPlace: number;
  of: number;
}
/** One model the chooser can pick, with what its rows show: score and cost per task and time per task as the Compare page works them out, the release month, and other names it goes by (for search). */
export interface CompareOption {
  id: string;
  name: string;
  labId: string;
  labName: string;
  rank?: number;
  score?: number;
  cost?: number;
  tpt?: number;
  date?: string;
  aka?: string[];
}
export interface ModelCompareView {
  mixName: string;
  models: number;
  costBasis: CostBasis;
  a: CompareSide;
  b?: CompareSide;
  /** Both costs are Artificial Analysis' because the ranking's own source has none for these models. */ costFallback?: {
    from: "aa";
    missing: string[];
  };
  benches: CompareBench[];
  options: CompareOption[];
  labColors: ModelView["labColors"];
}

const bestPerModel = (ranked: RankedVariant[]) => {
  const seen = new Set<string>();
  return ranked.filter((r) => !seen.has(r.model.id) && !!seen.add(r.model.id));
};

/** Two models side by side on one ranking, and the benchmarks they share. Without a second model, what it takes to choose one. */
export function compareView(
  snapshot: Snapshot,
  aId: string,
  bId: string | undefined,
  mix: IndexConfig,
  costConfig: IndexConfig,
): ModelCompareView {
  const shared = field(snapshot, mix, costConfig),
    { result, perBench } = shared;
  const loose = (shared.loose ??= computeIndex(snapshot, { ...mix, variants: "all", strictness: 0 })),
    panels = (shared.loosePanels ??= panelValues(snapshot, loose.ranked, mix));
  const best = bestPerModel(result.ranked),
    models = new Map(snapshot.models.map((m) => [m.id, m])),
    labs = new Map(snapshot.labs.map((l) => [l.id, l]));
  const rowOf = (shared.rows ??= (() => {
    const byVariant = new Map<string, RankedVariant>(),
      byModel = new Map<string, RankedVariant>();
    for (const r of loose.ranked) {
      if (!byVariant.has(r.variant.id)) byVariant.set(r.variant.id, r);
      if (!byModel.has(r.model.id)) byModel.set(r.model.id, r);
    }
    return { byVariant, byModel };
  })());
  const rankAt = new Map(best.map((r, i) => [r.model.id, i]));
  const side = (id: string): CompareSide => {
    const m = models.get(id)!,
      lab = labs.get(m.labId),
      at = rankAt.get(id) ?? -1,
      ranked = at >= 0 ? best[at] : undefined;
    const row = (ranked && rowOf.byVariant.get(ranked.variant.id)) ?? rowOf.byModel.get(id);
    return {
      id,
      name: m.name,
      ...(lab ? { lab: { id: lab.id, name: lab.name, color: lab.color } } : {}),
      releaseDate: m.releaseDate,
      ...(ranked ? { rank: at + 1, score: ranked.score, effort: ranked.variant.effort } : {}),
      ...(row
        ? {
            costUsd: row.costUsd != null && row.costUsd >= 0 ? row.costUsd : undefined,
            speed: row.speed && row.speed > 0 ? row.speed : undefined,
            tpt: panels.tpt(row),
            latency: panels.latency(row),
            tokens: panels.tokens(row),
          }
        : {}),
    };
  };
  const a = side(aId),
    b = bId ? side(bId) : undefined;
  // A side the ranking's own cost source has no cost for (T3 Code has none for a new model): both sides take Artificial Analysis' cost per task
  // on the same plan pricing, so the pair stays comparable. A ranking that names its cost source keeps it.
  let costFallback: ModelCompareView["costFallback"];
  if (b && (a.costUsd == null || b.costUsd == null) && !mix.costSource && loose.costSource !== "aa") {
    const cache = (shared.aa ??= {});
    const [aa] = (cache.loose ??= (() => {
      const r = computeIndex(snapshot, { ...mix, variants: "all", costSource: "aa", strictness: 0 });
      return [r, panelValues(snapshot, r.ranked, mix)];
    })());
    const aaCost = (id: string) => {
      const at = rankAt.get(id) ?? -1,
        v = at >= 0 ? best[at].variant.id : undefined,
        r = (v ? aa.ranked.find((x) => x.variant.id === v) : undefined) ?? aa.ranked.find((x) => x.model.id === id);
      return r?.costUsd != null && r.costUsd >= 0 ? r.costUsd : undefined;
    };
    const x = aaCost(a.id),
      y = aaCost(b.id);
    if (x != null && y != null) {
      costFallback = { from: "aa", missing: [a, b].filter((s) => s.costUsd == null).map((s) => s.name) };
      a.costUsd = x;
      b.costUsd = y;
    }
  }
  const older = new Set(
    snapshot.benchmarks.map((x) =>
      x.versionPolicy?.kind === "fresh"
        ? x.versionPolicy.supersedes
        : x.versionPolicy?.kind === "fallback"
          ? x.versionPolicy.fallbackTo
          : undefined,
    ),
  );
  const benches = !bId
    ? []
    : snapshot.benchmarks
        .flatMap((x): CompareBench[] => {
          const categories = categoriesOf(x).filter((c) => !NOT_A_DOMAIN.has(c));
          if (x.proxy || x.variantOf || x.stoppedPublishing || older.has(x.id) || !categories.length) return [];
          const first = new Map<string, BenchRow>();
          for (const r of perBench.get(x.id) ?? []) if (!first.has(r.modelId)) first.set(r.modelId, r);
          const mine = first.get(aId),
            theirs = first.get(bId!),
            all = [...first.values()].map((r) => r.value);
          if (!mine || !theirs || all.length < 3) return [];
          // Counted from the values, not from the rows' order: models with the same result get the same rank and the same place, whichever the data lists first.
          const better = (p: number, q: number) => (x.higherIsBetter === false ? p < q : p > q);
          const rank = (v: number) => 1 + all.filter((o) => better(o, v)).length,
            place = (v: number) => all.filter((o) => better(v, o)).length / (all.length - 1);
          return [
            {
              id: x.id,
              name: x.shortName ?? x.name,
              categories,
              unit: x.unit,
              higherIsBetter: x.higherIsBetter,
              a: mine.value,
              b: theirs.value,
              aRank: rank(mine.value),
              bRank: rank(theirs.value),
              aPlace: place(mine.value),
              bPlace: place(theirs.value),
              of: all.length,
            },
          ];
        })
        .sort((p, q) => Math.abs(q.aPlace - q.bPlace) - Math.abs(p.aPlace - p.bPlace) || p.name.localeCompare(q.name));
  if (!shared.options) {
    const counts = new Map<string, number>();
    for (const rows of perBench.values())
      for (const id of new Set(rows.map((r) => r.modelId))) counts.set(id, (counts.get(id) ?? 0) + 1);
    const ranked = new Set(best.map((r) => r.model.id)),
      rest = snapshot.models
        .filter((m) => !ranked.has(m.id) && (counts.get(m.id) ?? 0) >= 10)
        .sort((p, q) => (q.releaseDate ?? "").localeCompare(p.releaseDate ?? "") || p.name.localeCompare(q.name));
    const lab = (id: string) => ({ labId: id, labName: labs.get(id)?.name ?? id });
    // Rounded for the wire: a row shows one decimal of score, four digits of cost and the time to the second.
    const present = (id: string): Omit<CompareOption, "id" | "name" | "labId" | "labName" | "rank"> => {
      const s = side(id),
        m = models.get(id)!,
        aka = otherNames(m.name, m.aliases);
      return {
        ...(s.score != null ? { score: +s.score.toFixed(1) } : {}),
        ...(s.costUsd != null ? { cost: +s.costUsd.toPrecision(4) } : {}),
        ...(s.tpt != null ? { tpt: +s.tpt.toFixed(1) } : {}),
        ...(m.releaseDate ? { date: m.releaseDate } : {}),
        ...(aka.length ? { aka } : {}),
      };
    };
    shared.options = [
      ...best.map((r, i) => ({
        id: r.model.id,
        name: r.model.name,
        ...lab(r.model.labId),
        rank: i + 1,
        ...present(r.model.id),
      })),
      ...rest.map((m) => ({ id: m.id, name: m.name, ...lab(m.labId), ...present(m.id) })),
    ];
  }
  const known = new Set(shared.options.map((o) => o.id)),
    extra = [a, ...(b ? [b] : [])]
      .filter((s) => !known.has(s.id))
      .map((s) => ({ id: s.id, name: s.name, labId: s.lab?.id ?? "", labName: s.lab?.name ?? "" }));
  return {
    mixName: mix.name,
    models: best.length,
    costBasis: effectiveBasis(costConfig.costBasis, hasSubscriptionPrices(snapshot)),
    a,
    b,
    ...(costFallback ? { costFallback } : {}),
    benches,
    options: [...shared.options, ...extra],
    labColors: Object.fromEntries(snapshot.labs.map((l) => [l.id, l.color])),
  };
}

export const presetConfig = (snapshot: Snapshot, key: string): IndexConfig =>
  key === "preset:si" && hasSingularity(snapshot)
    ? singularityMix()
    : key === "preset:aa"
      ? defaultPriorsMix(snapshot)
      : defaultConfig(snapshot);

const rankedSets = new WeakMap<Snapshot, Map<string, Set<string>>>();
function ranksModel(snapshot: Snapshot, config: IndexConfig, modelId: string): boolean {
  const key = JSON.stringify(config),
    forSnapshot = rankedSets.get(snapshot) ?? rankedSets.set(snapshot, new Map()).get(snapshot)!;
  let ranked = forSnapshot.get(key);
  if (!ranked) {
    ranked = new Set(computeIndex(snapshot, { ...config, variants: "all" }).ranked.map((r) => r.model.id));
    forSnapshot.set(key, ranked);
  }
  return ranked.has(modelId);
}

/** The standard ranking a visitor with no rankings of their own sees: the first that ranks this model. */
export function defaultPreset(snapshot: Snapshot, modelId: string): string {
  const keys = ["preset:general", "preset:aa", ...(hasSingularity(snapshot) ? ["preset:si"] : [])];
  return keys.find((key) => ranksModel(snapshot, presetConfig(snapshot, key), modelId)) ?? "preset:general";
}

/** The page's view for a visitor's own situation: the picked ranking, else the first of their rankings that ranks this model. */
export function chosenView(
  base: Snapshot,
  modelId: string,
  options: RankingOption[],
  picked: RankingOption | undefined,
  ready: boolean,
  applyPrefs: (c: IndexConfig) => IndexConfig,
) {
  const configOf = (o: RankingOption) => o.config ?? presetConfig(base, o.key);
  const withImports = (o: RankingOption) => (o.imports?.length ? mergeImports(base, o.imports).snapshot : base);
  const general = options.find((o) => o.key === "preset:general")!;
  const auto = ready ? (options.find((o) => ranksModel(withImports(o), configOf(o), modelId)) ?? general) : general;
  const current = picked ?? auto;
  const snapshot = withImports(current);
  return {
    key: current.key,
    snapshot,
    view: modelView(snapshot, modelId, applyPrefs(configOf(current)), applyPrefs(defaultConfig(snapshot)), {
      inlineOthers: true,
    }),
  };
}

/** What the compare and model pages count, for the search bar's answers (`search-facts.ts`): the same numbers, for every model at once. */
export { field as rankingField, standing as categoryStanding, olderIds, NOT_A_DOMAIN, DOMAIN_MIN_BENCHMARKS };
