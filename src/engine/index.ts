import { publishedSI } from "../data/singularity";
import { planResetBoosts, promoEnd, resetBoostFor } from "../data/plan-resets";
import { isOwnPlan } from "../data/plan-defaults";
import { effectiveBasis, subscriptionPrices, type CostBasis, type SubscriptionPrice } from "../data/subscription";
import { supersededModelIds } from "./superseded";
import { fillModels, qualifyingModelIds } from "../lib/chart-focus";
import { progressEstimates, type ScoreEstimate } from "./progress-estimate";
import {
  costSourceOf,
  taskMetricData,
  taskMetricDescription,
  timeSourceOf,
  type TaskMetricSource,
} from "../data/task-metrics";
import type { Benchmark, FocusId, Model, Observation, Snapshot, SpeedTierId, Variant } from "../data/types";
import { columnsOf, DEFAULT_RANK, effortLocked, ROW_FLAGS, type Columns, type EstimationRoute } from "../data/columns";
import { AA_V5_WEIGHTS, aaComponentWeights, onCurrentAA } from "../data/aa-index";
import { methodScorer, type MethodScore, type ScoringFit, type ScoringMethod } from "./scoring";

export {
  barShare,
  EPOCH_ECI,
  isScoringMethod,
  scoreBarBase,
  scoringLabel,
  scoringNote,
  type MethodScore,
  type ScoringFit,
  type ScoringMethod,
} from "./scoring";

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

export interface IndexConfig {
  id: string;
  name: string;
  /** benchmarkId -> weight (any positive scale; shares are computed). 0 or absent = not included. */
  weights: Record<string, number>;
  /** Explicitly required benchmarks: a variant without a value here is excluded. */
  required: string[];
  /** Legacy field: `cut=` URLs derive strictness from it via strictnessOf. Default 5. */
  cutoff: number;
  /** For missing non-required benchmarks: estimate from peers (true) or renormalize weights (false). */
  estimateMissing: boolean;
  /** Rank every reasoning-effort variant, or only each model's best variant. */
  variants: "all" | "best";
  effortMatching?: "calibrated" | "nearest" | "strict";
  strictness?: number;
  optional?: string[];
  rankingVariants?: "all" | "best";
  paretoVariants?: "all" | "best";
  /** Reasoning efforts the cost, time and speed charts show; unset shows every effort except `none`. Models without effort levels always show. */
  efforts?: string[];
  /** Efforts the ranking list shows; unset shows them all. */
  rankingEfforts?: string[];
  /** The ranking list also shows each row's cost per task and time per task. Off unless chosen. */
  taskColumns?: boolean;
  /** Speed tiers the cost, time and speed charts show (`standard`, `flex`, `fast`, `ultrafast`); unset is standard only. A model without a picked tier stays at standard. */
  speedTiers?: string[];
  costSource?: TaskMetricSource;
  /** Price cost per task at API list prices (default) or at the lab's subscription plan. */
  costBasis?: CostBasis;
  /** `true`: plans are cheaper by what limit resets gave their subscribers in the last 30 days. Off by default: the plan is priced as measured. Only matters on the subscription basis. (`false` is what older saved configs carry: the same as unset.) */
  planResets?: boolean;
  /** Claude Fable 5.2 reset grants the visitor holds (1 to 3, by paid tenure), counted when resets are. Unset: 1, the number every eligible account got. */
  fableResets?: number;
  /** `false`: a model free today is priced on its paid plans, or API price with none. Unset counts free tiers. Only matters on the subscription basis. */
  freeTiers?: boolean | "limited";
  /** Which reading of a model's plan rate to use where there are two (Fable 5.2: unset is the shared weekly limit, "own" counts only the Fable a plan can buy). Only matters on the subscription basis. */
  planReading?: string;
  /** Subscription basis: the plan to price each lab's models at (lab id → plan name, from the source's plan list). A lab not named, or a model without that plan, uses its median plan. */
  subscriptionPlans?: Record<string, string>;
  timeSource?: TaskMetricSource;
  /** Optional filters */
  labs?: string[]; // include only these labIds
  excludeModels?: string[]; // modelIds
  /** Legacy allowlist. New visibility choices use `excludeModels` so future models can rank. */
  onlyModels?: string[];
  releasedAfter?: string; // ISO date
  /** Highlighted models on charts: model ids (their best effort) or variant ids (that effort). Ranking ignores it. */
  highlight?: string[];
  /** Onboarding focus preset that produced this index; ranking ignores it. */
  focus?: FocusId;
  /**
   * What the score is. Unset: the weighted average of the mix's scores. "irt": the model's ability under an item response
   * fit, shown as the index score it is expected to average (0 to 100). "eci": an ECI-style capability on Epoch's open-ended
   * scale. See ./scoring.ts. The same models are ranked either way.
   */
  scoring?: ScoringMethod;
}

export const DEFAULT_CUTOFF = 5;

export function strictnessOf(config: Pick<IndexConfig, "strictness" | "cutoff">): number {
  return Math.min(
    100,
    Math.max(0, config.strictness ?? (config.cutoff <= 0 ? 100 : 50 * Math.log10(50 / config.cutoff))),
  );
}

export function isBenchmarkRequired(config: IndexConfig, id: string): boolean {
  return config.required.includes(id);
}

/** Minimum share of index weight a variant must have measured data for: strictness percent as a fraction. */
export function minMeasuredShare(config: IndexConfig): number {
  return strictnessOf(config) / 100;
}

export function chartVariantMode(config: IndexConfig, chart: "ranking" | "pareto"): "all" | "best" {
  return chart === "ranking" ? (config.rankingVariants ?? "best") : (config.paretoVariants ?? "all");
}

/** The efforts an index shows on its metric charts when it names none: `none` is off. */
export const EFFORT_CHOICES = ["none", "low", "medium", "high", "xhigh", "max", "persistent"] as const;
export const DEFAULT_EFFORTS: string[] = EFFORT_CHOICES.filter((e) => e !== "none");

/** Ranked variants limited to the chosen efforts. `minimal` counts as `low`; a variant with no effort levels (`default`) always stays. */
export function filterEfforts<T extends { variant: { effort: string } }>(
  ranked: T[],
  efforts?: string[],
  unset: readonly string[] = DEFAULT_EFFORTS,
): T[] {
  const on = new Set(efforts ?? unset);
  return ranked.filter(
    ({ variant: { effort } }) => effort === "default" || on.has(effort === "minimal" ? "low" : effort),
  );
}

/** The ranking list: the efforts the index shows there (unset: all, since a model's best effort may be `none`), then best or all per model. */
export function rankingRows(ranked: RankedVariant[], config: IndexConfig): RankedVariant[] {
  return selectVariants(
    filterEfforts(ranked, config.rankingEfforts, EFFORT_CHOICES),
    chartVariantMode(config, "ranking"),
  );
}

export function selectVariants(ranked: RankedVariant[], mode: "all" | "best"): RankedVariant[] {
  const seen = new Set<string>();
  // A model ranks on what was run: its author's estimates lead only when there is nothing else.
  const ran =
    mode === "best" && ranked.some((r) => r.authorEstimate)
      ? new Set(ranked.flatMap((r) => (r.authorEstimate ? [] : [r.model.id])))
      : undefined;
  const out = ranked
    .filter((r) => {
      if (mode === "best" && (seen.has(r.model.id) || (r.authorEstimate && ran?.has(r.model.id)))) return false;
      seen.add(r.model.id);
      return true;
    })
    .map((r, i) => ({ ...r, rank: i + 1, onFrontier: false }));
  markFrontier(out);
  return out;
}

/** First-visit mix, matching the shared General frontier configuration. */
/** Six months before the given (or current) date — the default model-age cutoff. */
export function defaultReleasedAfter(from?: string): string {
  // UTC throughout: local-time month math shifts the date across DST and timezones, so server
  // (UTC) and browser would pick different cutoffs and render different rankings.
  const d = from ? new Date(from) : new Date(),
    day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() - 6);
  // A month too short for the day rolls over (Aug 31 to Mar 3), which would move the cutoff back on Sep 1: end on its last day.
  if (d.getUTCDate() !== day) d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

/**
 * The index every visitor starts with: Artificial Analysis' Intelligence Index evaluations at AA's weights (the newest
 * version in the snapshot, else v5.0's), since AA runs every new model on all of them. Unlike the Artificial Analysis
 * preset it keeps the usual coverage floor and peer estimates, so a model missing one evaluation is still ranked.
 */
export function defaultConfig(snapshot: Snapshot, id = "general", name = "General frontier"): IndexConfig {
  return {
    id,
    name,
    weights: (snapshot?.benchmarks && aaComponentWeights(snapshot)) || { ...AA_V5_WEIGHTS },
    required: [],
    strictness: 50,
    cutoff: DEFAULT_CUTOFF,
    estimateMissing: true,
    variants: "best",
  };
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

export interface BenchValue {
  benchmarkId: string;
  /** normalized 0-100 (percent benchmarks are raw; others min-max over the pool, inverted if lower is better) */
  value: number;
  raw?: number;
  estimated: boolean;
  estimateKind?: "effort" | "calibrated-fallback" | "performance" | "peer";
  /** which concrete benchmark supplied it (fallback versions) */
  from?: string;
  sourceVariantId?: string;
  sourceUrl?: string;
  substituted?: boolean;
  effortFactor?: number;
  evidence?: string[];
  /** peer estimates only: typical range, in the same units as `value` */
  estimateRange?: [number, number];
  /** peer estimates only: the models whose scores produced it, heaviest first */
  donors?: PeerDonor[];
}

export interface PeerDonor {
  variantId: string;
  value: number;
  weight: number;
}

export interface RankedVariant {
  variant: Variant;
  model: Model;
  score: number;
  /** share of total weight backed by observed (not estimated) values */
  coverage: number;
  /** share of total weight backed by measured values (observed or effort-substituted) */
  measuredShare: number;
  values: BenchValue[];
  mixedEfforts?: boolean;
  /** measured cost per task, when known */
  costUsd?: number;
  costSource?: string;
  /** Set when `costUsd` is priced at this subscription plan instead of the API. */
  costPlan?: SubscriptionPrice;
  /** output speed tok/s when known */
  speed?: number;
  onFrontier: boolean;
  rank: number;
  /** Not ranked: the index could not score this model, so its score is estimated (see `progressEstimates`). */
  scoreEstimate?: ScoreEstimate;
  /** A published per-model index scored at this effort by Priors (`scripts/scrape/si-efforts.ts`): the benchmarks it rests on and its 90% range. */
  effortFit?: { pairs: number; range?: [number, number] };
  /** On one benchmark alone: its author estimated this score rather than running it (the row's note says so). */
  authorEstimate?: true;
  /** The score is Singularity Index's own, on the ECI scale: bars start at 100, as they do for the ECI-style method. */
  eciScale?: boolean;
  /** Set when `score` comes from a scoring method other than the weighted average (`IndexConfig.scoring`): its interval, and the average it replaced. */
  method?: MethodScore;
  /** A chart row for this model on a speed tier (`src/data/speed-tiers.ts`), not a row the index ranked. */
  speedTier?: AppliedSpeedTier;
}

export interface AppliedSpeedTier {
  id: SpeedTierId;
  name: string;
  /** The row this one was made from. */
  baseVariantId: string;
  priceMultiple: number;
  speedMultiple?: number;
  speedSource?: string;
  errorRate?: number;
  /** On subscription pricing: this tier is billed at API rates, because no plan covers it. */
  apiRates?: boolean;
  /** On subscription pricing: how fast it spends the plan's allowance, and the plan it is priced on. */
  usageMultiple?: number;
  plan?: string;
}

export interface IndexResult {
  config: IndexConfig;
  /** benchmarks actually used (weight > 0), with resolved shares */
  benchmarks: { benchmark: Benchmark; share: number; required: boolean }[];
  ranked: RankedVariant[];
  /** variants dropped for missing required benchmarks or insufficient measured coverage (distinct from config.excludeModels display-filtering) */
  excluded: {
    variant: Variant;
    model: Model;
    missing: string[];
    reason: "required" | "coverage";
    measuredShare: number;
  }[];
  /** modelIds that pass every filter except the user's model visibility picks (for the model picker) */
  candidateModelIds: string[];
  /** Model ids omitted by this default view. An explicit selection overrides it. */
  autoHidden: string[];
  /** Models left out for coverage, with a score estimated from AA's Progress Index: the release-date chart draws them, nothing ranks them. A default view drops superseded ones as it does for `ranked`. */
  estimated: RankedVariant[];
  /** The cost and time sources this view reads: the chosen ones, else the defaults fitted to these rows (`costSourceOf`, `timeSourceOf`). */
  costSource: TaskMetricSource;
  timeSource: TaskMetricSource;
  /** The curves behind the scores, when the index uses a scoring method other than the weighted average. */
  fit?: ScoringFit;
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export function inferredObservation(o: Observation) {
  return Boolean(
    o.details?.priorsEstimate ||
    (o.details?.realIndex as { effortAttribution?: string } | undefined)?.effortAttribution === "assumed-top",
  );
}

// Plain locals: the loops below read these millions of times, and tsx (the scrape, the library) turns an import into a getter.
const { ROW_ASSUMED_TOP, ROW_CROSS_EFFORT, ROW_EFFORT_FIT, ROW_INFERRED, ROW_NOTE_ESTIMATED, ROW_PERFORMANCE } =
  ROW_FLAGS;
const ROW_EFFORT = ROW_CROSS_EFFORT | ROW_EFFORT_FIT;
// Where the last lookup landed: the benchmark holding the row, whose variant it is, and the conversion if it took one.
let foundBench = 0,
  foundVariant = 0,
  foundValue = 0,
  foundRoute: EstimationRoute | undefined;

/** Resolve a logical benchmark value through fallback chains: the row, or -1. */
function lookup(c: Columns, b: number, v: number, depth = 0, allowEstimated = true, allowCrossEffort = true): number {
  const r = c.at[v * c.nb + b];
  if (r >= 0) {
    const f = c.flags[r];
    if ((!(f & ROW_INFERRED) || allowEstimated) && (allowCrossEffort || !(f & (ROW_CROSS_EFFORT | ROW_PERFORMANCE)))) {
      foundBench = b;
      foundRoute = undefined;
      return r;
    }
  }
  if (depth >= 4) return -1;
  const fallback = c.fallback[b];
  if (fallback >= 0) {
    const version = lookup(c, fallback, v, depth + 1, allowEstimated, allowCrossEffort);
    if (version >= 0) return version;
  }
  const routes = allowEstimated ? c.routes[b] : undefined;
  if (routes)
    for (const route of routes) {
      const source = c.at[v * c.nb + route.source],
        factor = route.variantFactors?.[c.variantIds[v]] ?? route.factor;
      if (source < 0 || c.flags[source] & ROW_INFERRED || !Number.isFinite(factor) || factor < 0) continue;
      foundBench = route.source;
      foundRoute = route;
      foundValue = clamp(c.value[source] * factor, 0, 100);
      return source;
    }
  return -1;
}

function lookupEffort(
  c: Columns,
  b: number,
  v: number,
  target: number,
  siblings: number,
  strictEffort: boolean,
  allowEstimated: boolean,
): number {
  foundVariant = v;
  const exact = lookup(c, b, v, 0, allowEstimated, !strictEffort);
  if (exact >= 0 || strictEffort || siblings < 0) return exact;
  const members = c.siblings[siblings];
  // Bounded by the benchmark count, which also ends a chain that loops.
  for (let id = b, steps = 0; id >= 0 && steps <= c.nb; id = c.fallback[id], steps++) {
    let best = -1,
      bestVariant = -1,
      bestRank = 0;
    for (let i = 0; i < members.length; i++) {
      const u = members[i],
        r = c.at[u * c.nb + id];
      if (r < 0 || c.flags[r] & ROW_INFERRED) continue;
      const rank = c.idRank[u];
      if (
        best < 0 ||
        (Math.abs(rank - target) - Math.abs(bestRank - target) ||
          rank - bestRank ||
          c.variantIds[u].localeCompare(c.variantIds[bestVariant])) < 0
      ) {
        best = r;
        bestVariant = u;
        bestRank = rank;
      }
    }
    if (best >= 0) {
      foundBench = id;
      foundRoute = undefined;
      foundVariant = bestVariant;
      return best;
    }
  }
  return -1;
}

function measuredNormalizer(c: Columns, b: number) {
  let norm = c.measured[b];
  if (!norm) {
    const values: number[] = [];
    for (let v = 0, slot = b; v < c.nv; v++, slot += c.nb) if (c.at[slot] >= 0) values.push(c.value[c.at[slot]]);
    norm = c.measured[b] = makeNormalizer(c.bench[b]!, values);
  }
  return norm;
}

/** Paired benchmarks it takes for an effort ratio to count for half its measured size. */
export const EFFORT_PRIOR_PAIRS = 2;
/**
 * A ratio from one or two paired benchmarks is mostly that benchmark's quirk: BullshitBench v2 scores Qwen 3.8 27B at 79
 * with no reasoning and 29 at max, and that ×2.7 once lifted its no-reasoning Arena WebDev estimate to 100. So the ratio
 * is capped at 4× either way and pulled toward 1 in log space by n / (n + EFFORT_PRIOR_PAIRS). Evidence that less effort
 * scores above more (`step` < 0: estimating a lower effort than the source), or more below less, gives no estimate.
 */
export function shrinkEffortFactor(ratio: number, pairs: number, step: number): number | undefined {
  if ((step < 0 && ratio > 1) || (step > 0 && ratio < 1)) return undefined;
  return Math.exp((Math.log(clamp(ratio, 0.25, 4)) * pairs) / (pairs + EFFORT_PRIOR_PAIRS));
}

/** Published fixed scales for benchmarks whose snapshots predate a `normalization` field. */
const FIXED_SCALES: Record<string, { min: number; max: number }> = { "aa-omniscience": { min: -100, max: 100 } };

/**
 * Percent and fixed-scale benchmarks are used as published. Other units are never stretched so the
 * best model reads 100: Elo becomes the expected win rate against the pool's median model, and other
 * open-ended units map through a logistic around the pool median (spread-scaled), so leaders sit well
 * below 100 unless they are far ahead.
 */
function makeNormalizer(b: Benchmark, values: number[]): (v: number) => number {
  const fixed = b.normalization?.kind === "linear" ? b.normalization : FIXED_SCALES[b.id];
  if (fixed) {
    const { min, max } = fixed;
    return (v) => clamp(((b.higherIsBetter ? v - min : max - v) / (max - min)) * 100, 0, 100);
  }
  if (b.unit === "percent" && b.higherIsBetter) return (v) => clamp(v, 0, 100);
  if (b.unit === "percent" && !b.higherIsBetter) return (v) => clamp(100 - v, 0, 100);
  const finite = values.filter(Number.isFinite);
  if (finite.length < 2) return () => 50;
  // log scale for cost- and time-like units so a 10x cheaper model isn't crushed into the corner
  const tf = b.unit === "usd" || b.unit === "seconds" ? (x: number) => Math.log10(Math.max(x, 1e-6)) : (x: number) => x;
  const t = finite.map(tf).sort((x, y) => x - y);
  const median = t.length % 2 ? t[(t.length - 1) / 2] : (t[t.length / 2 - 1] + t[t.length / 2]) / 2;
  const sign = b.higherIsBetter ? 1 : -1;
  if (b.unit === "elo") return (v) => 100 / (1 + 10 ** ((sign * (median - v)) / 400));
  const mad = t.map((x) => Math.abs(x - median)).sort((x, y) => x - y)[Math.floor(t.length / 2)];
  const spread = Math.max(1.4826 * mad, (t[t.length - 1] - t[0]) / 6, 1e-9);
  if (t[t.length - 1] - t[0] < 1e-9) return () => 50;
  return (v) => 100 / (1 + Math.exp((-sign * (tf(v) - median)) / spread));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** "1.5%" / "12%" — a plan's cost as a share of API price. */
export const subscriptionShare = (ratio: number) =>
  `${(ratio * 100).toFixed(ratio < 0.1 ? 1 : 0).replace(/\.0$/, "")}%`;

export const SPEED_BENCHMARK = "aa-output-speed";

/** Pages that show an index pass `PAGE_VIEW` so an uncurated one leaves out superseded model versions; internal callers see every model. */
export interface ViewOptions {
  defaultView?: boolean;
  /** Peer estimation method. Default blends the mix match with a full-panel ratio match; "mix" is the original, kept for backtests. */
  peerMethod?: "blend" | "mix";
  /** Price cost per task from this benchmark's own measured cost (its observations' `costUsd`) instead of the index's task-metric source. A benchmark's page sets it; it is not part of a stored index. */
  costBenchmark?: string;
  /** Match the cost chart's default model selection on the data page. */
  costFocus?: boolean;
}
export const PAGE_VIEW: ViewOptions = { defaultView: true };
export const DATA_PAGE_VIEW: ViewOptions = { defaultView: true, costFocus: true };

function defaultHidden(rows: RankedVariant[], config: IndexConfig, costFocus: boolean, keep: string[]): Set<string> {
  const superseded = supersededModelIds(rows, keep);
  if (costFocus) {
    // Use the selected source plus known free tiers. An effort qualifies the entire model.
    const current = rows.filter((r) => !superseded.has(r.model.id));
    const priced = filterEfforts(current, config.efforts).flatMap((r) =>
      r.costUsd != null && r.costUsd >= 0 ? [{ r, x: r.costUsd }] : [],
    );
    if (priced.length) {
      // A high score belongs on the leaderboard whether or not anyone has priced the model.
      const shown = fillModels(qualifyingModelIds(priced, "lower", keep), current);
      return new Set(rows.map((r) => r.model.id).filter((id) => !shown.has(id)));
    }
  }
  // An index with no comparable costs can still show a ranking.
  return superseded;
}

/** `reuse`: pass one object to a run of calls that mostly change weights, and what weights cannot change is kept between them (see `poolFor`). */
export function computeIndex(
  snapshot: Snapshot,
  asked: IndexConfig,
  view: ViewOptions = {},
  reuse?: PoolReuse,
): IndexResult {
  const c = columnsOf(snapshot),
    config = onCurrentAA(snapshot, asked);
  const shares = sharesOf(c, config);
  if (!shares.length)
    return {
      config,
      benchmarks: [],
      ranked: [],
      excluded: [],
      candidateModelIds: [],
      autoHidden: [],
      estimated: [],
      costSource: costSourceOf(config.costSource),
      timeSource: timeSourceOf(snapshot, config.timeSource),
    };
  const regular =
    effectiveBasis(config.costBasis) === "subscription"
      ? subscriptionPrices(snapshot, config.subscriptionPlans, {
          free: config.freeTiers === false ? false : config.freeTiers === "limited" ? "limited" : true,
          reading: config.planReading,
        })
      : undefined;
  const plans = regular;
  const detailFor = (costSource: TaskMetricSource): Detail => ({
    costData: taskMetricData(snapshot, view.costBenchmark ?? costSource, "cost"),
    costSource,
    plans,
    resetBoosts:
      plans && config.planResets === true ? planResetBoosts(snapshot, { fableResets: config.fableResets }) : undefined,
    excluded: [],
    candidateModelIds: [],
  });
  const costSource = costSourceOf(config.costSource),
    detail = detailFor(costSource);
  const ranked = rankVariants(
    c,
    config,
    shares,
    poolFor(
      c,
      config,
      shares.map((s) => s.benchmark),
      view,
      true,
      reuse,
    ),
    view,
    detail,
  );
  const excluded = detail.excluded;
  let out = ordered(ranked, config);
  markFrontier(out);
  // Apply display defaults after scoring so hidden models still shape normalization.
  const keep = (config.highlight ?? []).map((h) => h.split("@")[0]);
  const curated = !view.defaultView || config.excludeModels !== undefined || config.onlyModels !== undefined;
  const hidden = curated ? new Set<string>() : defaultHidden(out, config, !!view.costFocus, keep);
  let estimated = progressEstimates(snapshot, ranked, excluded, config.variants === "best");
  // Estimates never change which ranked models a view drops; they only go when a newer version replaces them.
  if (!curated && estimated.length) {
    const gone = supersededModelIds([...out, ...estimated], keep);
    estimated = estimated.filter((r) => !gone.has(r.model.id));
  }
  if (hidden.size) {
    out = out.filter((r) => !hidden.has(r.model.id));
    out.forEach((r, i) => (r.rank = i + 1));
  }
  return {
    config,
    benchmarks: shares,
    ranked: out,
    excluded,
    costSource,
    timeSource: timeSourceOf(snapshot, config.timeSource, ranked),
    candidateModelIds: detail.candidateModelIds,
    autoHidden: [...hidden],
    estimated,
    ...(detail.fit ? { fit: detail.fit } : {}),
  };
}

/** Scores alone, for a walk over many dates: rows carry no per-benchmark values, costs or exclusions. The same arithmetic as `computeIndex`. */
export function rankScores(c: Columns, config: IndexConfig): RankedVariant[] {
  const shares = sharesOf(c, config);
  return shares.length
    ? ordered(
        rankVariants(
          c,
          config,
          shares,
          poolFor(
            c,
            config,
            shares.map((s) => s.benchmark),
            {},
            false,
          ),
          {},
        ),
        config,
      )
    : [];
}

/** Pools a scorer keeps, each about 0.1 MB for a mix of 12 benchmarks. A search returns to the same few benchmarks with other weights. */
const SCORER_POOLS = 64;
/**
 * Scores many mixes of the same benchmarks with `computeIndex`'s own arithmetic, for a search that tries thousands: what the
 * weights and the choice among these benchmarks do not change is worked out once. The rows come in the same order with the same
 * scores; only the models in `brief` say what each benchmark gave them, and no row has costs. `undefined`: the mix uses another benchmark.
 */
export function mixScorer(
  snapshot: Snapshot,
  benchmarkIds: string[],
  brief: Set<string>,
): (config: IndexConfig) => RankedVariant[] | undefined {
  const c = columnsOf(snapshot),
    all = benchmarkIds.map((id) => c.bench[c.benchIndex.get(id) ?? -1]).filter((b) => b !== undefined);
  const bases = new Map<string, Base>(),
    pools = new Map<string, Pool>();
  return (asked) => {
    const config = onCurrentAA(snapshot, asked),
      shares = sharesOf(c, config),
      after = config.releasedAfter === undefined ? defaultReleasedAfter(c.date) : config.releasedAfter;
    if (!shares.length) return [];
    const settings: Partial<IndexConfig> & PoolConfig = { ...config };
    for (const key of NOT_IN_POOL) delete settings[key];
    const key = JSON.stringify([after, settings]),
      benchmarks = shares.map((s) => s.benchmark),
      poolKey = JSON.stringify([key, benchmarks.map((b) => b.id)]);
    let pool = pools.get(poolKey);
    if (!pool) {
      let base = bases.get(key);
      if (!base) bases.set(key, (base = resolveBase(c, settings, all, after)));
      if (!base.has(Int32Array.from(benchmarks, (b) => c.benchIndex.get(b.id)!))) return undefined;
      pool = resolvePool(c, settings, benchmarks, after, undefined, false, true, base);
    }
    pools.delete(poolKey);
    pools.set(poolKey, pool); // the one used longest ago goes first
    if (pools.size > SCORER_POOLS) pools.delete(pools.keys().next().value!);
    return ordered(rankVariants(c, config, shares, pool, {}, undefined, brief), config);
  };
}

function sharesOf(c: Columns, config: IndexConfig): IndexResult["benchmarks"] {
  const used = Object.entries(config.weights).filter(([id, w]) => {
    if (!(w > 0)) return false;
    const b = c.benchIndex.get(id);
    return b !== undefined && c.bench[b] !== undefined;
  });
  const total = used.reduce((a, [, w]) => a + w, 0);
  if (!used.length || total <= 0) return [];
  return used.map(([id, w]) => ({
    benchmark: c.bench[c.benchIndex.get(id)!]!,
    share: (w / total) * 100,
    required: isBenchmarkRequired(config, id),
  }));
}

function ordered(ranked: RankedVariant[], config: IndexConfig): RankedVariant[] {
  let out = ranked;
  if (config.variants === "best") {
    const best = new Map<string, RankedVariant>();
    for (const r of ranked) {
      const b = best.get(r.model.id);
      if (!b || r.score > b.score) best.set(r.model.id, r);
    }
    out = [...best.values()];
  }
  out.sort((a, b) => b.score - a.score);
  out.forEach((r, i) => (r.rank = i + 1));
  return out;
}

/** What a full result adds to the scores. */
interface Detail {
  costData: ReturnType<typeof taskMetricData>;
  /** The index's cost source, its default resolved against the snapshot (T3 Code's real use where present, else AA). */
  costSource: TaskMetricSource;
  plans?: Map<string, SubscriptionPrice>;
  resetBoosts?: ReturnType<typeof planResetBoosts>;
  excluded: IndexResult["excluded"];
  candidateModelIds: string[];
  fit?: ScoringFit;
}

// A resolved value's state, per cell (pool position × share).
const CELL_PRESENT = 1,
  CELL_SUBSTITUTED = 2,
  CELL_ESTIMATED = 4,
  CELL_EFFORT = 8;
const DONORS = 5;
/** More than the rounding between a mean of log differences and the mean of the logs of ratios. */
const ROUNDING = 1e-9;

/** `xs[k]` of the first `n` values once sorted; reorders them. */
function select(xs: Float64Array, n: number, k: number): number {
  let lo = 0,
    hi = n - 1;
  while (lo < hi) {
    const pivot = xs[(lo + hi) >> 1];
    let i = lo,
      j = hi;
    while (i <= j) {
      while (xs[i] < pivot) i++;
      while (xs[j] > pivot) j--;
      if (i <= j) {
        const t = xs[i];
        xs[i] = xs[j];
        xs[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  return xs[k];
}

const weigh = (list: Nearest, soft: number, methods: number, total: number) => {
  let sum = 0;
  for (let i = 0; i < list.n; i++) sum += 1 / (soft + list.dist[i]);
  for (let i = 0; i < list.n; i++) total += list.pred[i] * (1 / (soft + list.dist[i]) / sum / methods);
  return total;
};
/** The up to `DONORS` closest donors, ties in the order they came. */
class Nearest {
  n = 0;
  dist = new Float64Array(DONORS);
  pred = new Float64Array(DONORS);
  peer = new Int32Array(DONORS);
  add(dist: number, pred: number, peer: number) {
    if (this.n === DONORS && !(dist < this.dist[DONORS - 1])) return;
    let i = this.n < DONORS ? this.n++ : DONORS - 1;
    for (; i > 0 && dist < this.dist[i - 1]; i--) {
      this.dist[i] = this.dist[i - 1];
      this.pred[i] = this.pred[i - 1];
      this.peer[i] = this.peer[i - 1];
    }
    this.dist[i] = dist;
    this.pred[i] = pred;
    this.peer[i] = peer;
  }
}

// Config the pool never sees, so an edit to it keeps the pool. Any other field, and any added later, makes a new one.
const NOT_IN_POOL = ["weights", "subscriptionPlans"] as const;
type PoolConfig = Omit<IndexConfig, (typeof NOT_IN_POOL)[number]>;
type Pool = ReturnType<typeof resolvePool>;
/** The last pool a caller used, and a text copy of everything it was made from. Its owner decides how long it lives. */
export interface PoolReuse {
  last?: { c: Columns; key: string; pool: Pool };
}
/**
 * What a kept pool may hold, under 50 MB in all. A pool of more cells (45 bytes each) is not kept, so every call makes its own:
 * that takes about 330 benchmarks with every model shown. Peer estimates past this many numbers (8 bytes each) are worked out again on every call.
 */
const KEEP_CELLS = 6e5,
  KEEP_NUMBERS = 1e6;

/**
 * The pool for these settings: `reuse`'s last one when only weights moved, else a new one. A benchmark reaching or leaving
 * weight 0 changes `benchmarks`. Settings compare by content, so a list edited in place is a change too.
 * Only for snapshots: the history walker refills one `Columns` in place, so `rankScores` takes no `reuse`.
 */
function poolFor(
  c: Columns,
  config: IndexConfig,
  benchmarks: Benchmark[],
  view: ViewOptions,
  detail: boolean,
  reuse?: PoolReuse,
): Pool {
  const after = config.releasedAfter === undefined ? defaultReleasedAfter(c.date) : config.releasedAfter,
    peerMethod = view.peerMethod;
  if (!reuse) return resolvePool(c, config, benchmarks, after, peerMethod, detail, false);
  const seen: Partial<IndexConfig> & PoolConfig = { ...config };
  for (const key of NOT_IN_POOL) delete seen[key];
  // JSON writes NaN and the infinities as null.
  const key = JSON.stringify([after, peerMethod, benchmarks.map((b) => b.id), seen], (_, v) =>
    typeof v === "number" && !Number.isFinite(v) ? String(v) : v,
  );
  if (reuse.last?.c === c && reuse.last.key === key) return reuse.last.pool;
  reuse.last = undefined; // never two at once
  const pool = resolvePool(c, seen, benchmarks, after, peerMethod, detail, true);
  if (pool.keep) reuse.last = { c, key, pool };
  return pool;
}

/** Every cell of these variants (positions in the dataset's list) on these benchmarks: its state, its raw value and, in `norm` until the pool's scales are known, the effort ratio it takes. A cell never depends on the other benchmarks. */
function resolveCells(
  c: Columns,
  config: PoolConfig,
  benchmarks: Benchmark[],
  pooled: Int32Array,
  P: number,
  detail: boolean,
) {
  const { nb, at, value, flags, harness, vIndex, vRank, vSiblings, idRank, family, pairable } = c;
  const S = benchmarks.length,
    n = S * P,
    strictness = strictnessOf(config),
    shareBench = Int32Array.from(benchmarks, (b) => c.benchIndex.get(b.id)!);
  const cell = new Uint8Array(n),
    raw = new Float64Array(n),
    norm = new Float64Array(n);
  const cellRow = detail ? new Int32Array(n) : undefined,
    cellBench = detail ? new Int32Array(n) : undefined,
    cellFactor = detail ? new Float64Array(n) : undefined;
  const cellRoute = detail ? new Map<number, EstimationRoute>() : undefined,
    cellEvidence = detail ? new Map<number, string[]>() : undefined;
  const strict = Uint8Array.from(benchmarks, (b) =>
    config.effortMatching === "strict" || strictness === 100 || effortLocked(b) ? 1 : 0,
  );
  // Effort pairs repeat across a variant's benchmarks, so the paired evidence is read once for each donor.
  const pairBench = new Int32Array(pairable.length),
    pairNum = new Float64Array(pairable.length),
    pairDen = new Float64Array(pairable.length);
  const minimumPairs = strictness >= 95 ? 3 : strictness >= 75 ? 2 : 1;
  for (let pp = 0; pp < P; pp++) {
    const pos = pooled[pp],
      v = vIndex[pos];
    const to = vRank[pos] === DEFAULT_RANK ? -1 : vRank[pos];
    let pairDonor = -1,
      pairs = 0;
    const names = new Map<number, string[]>(); // a donor's paired benchmarks, one list for all the cells that use them all
    for (let s = 0; s < S; s++) {
      const row = lookupEffort(c, shareBench[s], v, vRank[pos], vSiblings[pos], strict[s] === 1, strictness < 100);
      if (row < 0) continue;
      const k = pp * S + s,
        donor = foundVariant,
        from = foundBench,
        route = foundRoute,
        f = flags[row];
      const estimated = route !== undefined || (donor === v && (f & ROW_INFERRED) !== 0),
        substituted = donor !== v;
      let factor = NaN;
      if (substituted) {
        const was = idRank[donor] === DEFAULT_RANK ? -1 : idRank[donor];
        if (was < 0 || to < 0 || strictness === 100 || (strictness >= 85 && Math.abs(was - to) > 1)) continue;
        if (pairDonor !== donor) {
          pairDonor = donor;
          pairs = 0;
          const a0 = v * nb,
            d0 = donor * nb;
          for (let i = 0; i < pairable.length; i++) {
            const b = pairable[i],
              a = at[a0 + b],
              d = at[d0 + b];
            if (
              a < 0 ||
              d < 0 ||
              (flags[a] | flags[d]) & (ROW_INFERRED | ROW_NOTE_ESTIMATED) ||
              harness[a] !== harness[d]
            )
              continue;
            const measure = measuredNormalizer(c, b),
              denominator = measure(value[d]),
              numerator = measure(value[a]);
            if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator < 5) continue;
            pairBench[pairs] = b;
            pairNum[pairs] = numerator;
            pairDen[pairs] = denominator;
            pairs++;
          }
        }
        // Ratio of means over paired, directly measured benchmarks outside the two version families. Each benchmark counts once.
        const f1 = family[shareBench[s]],
          f2 = family[from];
        let count = 0,
          top = 0,
          bottom = 0;
        for (let i = 0; i < pairs; i++) {
          const g = family[pairBench[i]];
          if (g !== f1 && g !== f2) {
            top += pairNum[i];
            bottom += pairDen[i];
            count++;
          }
        }
        if (count < minimumPairs) continue;
        const adjusted = shrinkEffortFactor(top / bottom, count, to - was);
        if (adjusted === undefined) continue;
        factor = adjusted;
        if (cellEvidence) {
          let list = count === pairs ? names.get(donor) : undefined;
          if (!list) {
            list = [];
            for (let i = 0; i < pairs; i++) {
              const g = family[pairBench[i]];
              if (g !== f1 && g !== f2) list.push(c.benchIds[pairBench[i]]);
            }
            if (count === pairs) names.set(donor, list);
          }
          cellEvidence.set(k, list);
        }
      }
      cell[k] =
        CELL_PRESENT |
        (substituted || estimated ? CELL_SUBSTITUTED : 0) |
        (estimated ? CELL_ESTIMATED : 0) |
        ((estimated ? f & ROW_EFFORT : substituted) ? CELL_EFFORT : 0);
      raw[k] = route ? foundValue : value[row];
      norm[k] = factor;
      if (detail) {
        cellRow![k] = row;
        cellBench![k] = from;
        cellFactor![k] = factor;
        if (route) cellRoute!.set(k, route);
      }
    }
  }
  return { cell, raw, norm, cellRow, cellBench, cellFactor, cellRoute, cellEvidence };
}

/** One variant's possible peers (places in the list it was asked over), and how close each is across every benchmark both have: `near` ranks them, `dist` and `ratio` are the exact figures, NaN until asked for. */
interface Kin {
  t: number;
  n: number;
  peers: Int32Array;
  near: Float64Array;
  dist: Float64Array;
  ratio: Float64Array;
  read: boolean;
}
/** Who resembles whom among these variants, which no mix changes. `keep`: each variant's `Kin` is kept, for a run of mixes; else the next one overwrites it. */
function likenessOf(c: Columns, pos: Int32Array, P: number, strictness: number, keep: boolean) {
  const { nb, at, value, flags, panelLog, vIndex, vModel, mReleaseMs, mTier, panel } = c,
    np = panel.length;
  const window = 365 - strictness * 2.75,
    minPanel = strictness >= 75 ? 10 : 8;
  const all: Kin[] = [],
    targetPanelAt = new Int32Array(np),
    targetPanelValue = new Float64Array(np),
    targetPanelLog = new Float64Array(np),
    ratios = new Float64Array(np);
  let last: Kin | undefined,
    panelFor = -1,
    panelCount = 0;
  // For each benchmark, visit just the variants with an eligible observation.
  // Keep the target's benchmark order so sums (and ties) round exactly as before.
  const indexPanel = () => {
    const start = new Int32Array(np + 1),
      pairs = new Int32Array(2 * P * np);
    let end = 0;
    for (let i = 0; i < np; i++) {
      for (let q = 0; q < P; q++) {
        const r = at[vIndex[pos[q]] * nb + panel[i]];
        if (r < 0 || panelLog[r] !== panelLog[r]) continue;
        pairs[end++] = q;
        pairs[end++] = r;
      }
      start[i + 1] = end;
    }
    return { start, pairs, shared: new Int32Array(P), gap: new Float64Array(P) };
  };
  let indexed: ReturnType<typeof indexPanel> | undefined;
  const kinOf = (t: number): Kin => {
    if (all[t]) return all[t];
    const kin: Kin = last ?? {
      t,
      n: 0,
      peers: new Int32Array(P),
      near: new Float64Array(P),
      dist: new Float64Array(P),
      ratio: new Float64Array(P),
      read: false,
    };
    kin.t = t;
    kin.n = 0;
    kin.read = false;
    const tm = vModel[pos[t]],
      tMs = mReleaseMs[tm],
      tTier = mTier[tm];
    for (let q = 0; q < P; q++) {
      const pm = vModel[pos[q]];
      if (pm === tm) continue; // don't lean on sibling efforts; they share the gap
      // NaN (no release date) compares false, so it never excludes.
      if (Math.abs((tMs - mReleaseMs[pm]) / 86_400_000) > window) continue;
      if (tTier && mTier[pm] && tTier !== mTier[pm]) continue;
      kin.peers[kin.n++] = q;
    }
    if (keep) all[t] = kin;
    else last = kin;
    return kin;
  };
  const target = (t: number) => {
    if (panelFor === t) return;
    panelFor = t;
    panelCount = 0;
    const t0 = vIndex[pos[t]] * nb;
    for (let i = 0; i < np; i++) {
      const r = at[t0 + panel[i]];
      if (r < 0 || flags[r] & ROW_INFERRED || !Number.isFinite(value[r]) || value[r] <= 0) continue;
      targetPanelAt[panelCount] = i;
      targetPanelValue[panelCount] = value[r];
      targetPanelLog[panelCount++] = Math.log(value[r]);
    }
  };
  // Ranks peers by the difference of logs, which costs a subtraction and is within rounding of the ratio's log. Only the peers that can make the top get the exact figures.
  const read = (kin: Kin) => {
    if (kin.read) return;
    kin.read = true;
    target(kin.t);
    if (panelCount < minPanel) {
      kin.near.fill(NaN, 0, kin.n);
      return;
    }
    const { start, pairs, shared, gap } = (indexed ??= indexPanel());
    shared.fill(0);
    gap.fill(0);
    for (let j = 0; j < panelCount; j++) {
      const b = targetPanelAt[j],
        x = targetPanelLog[j];
      for (let k = start[b]; k < start[b + 1]; k += 2) {
        const q = pairs[k];
        gap[q] += Math.abs(x - panelLog[pairs[k + 1]]);
        shared[q]++;
      }
    }
    for (let i = 0; i < kin.n; i++) {
      const q = kin.peers[i];
      kin.near[i] = shared[q] < minPanel ? NaN : gap[q] / shared[q];
      kin.dist[i] = NaN;
    }
  };
  const exact = (kin: Kin, i: number) => {
    target(kin.t);
    const q = vIndex[pos[kin.peers[i]]] * nb;
    let shared = 0,
      d = 0;
    for (let j = 0; j < panelCount; j++) {
      const r = at[q + panel[targetPanelAt[j]]];
      if (r < 0 || panelLog[r] !== panelLog[r]) continue;
      const ratio = targetPanelValue[j] / value[r];
      ratios[shared++] = ratio;
      d += Math.abs(Math.log(ratio));
    }
    kin.dist[i] = d / shared;
    kin.ratio[i] = select(ratios, shared, Math.floor(shared / 2));
  };
  return { kinOf, panel: read, exact };
}

/** Which models a config's filters let in, before its picks of single models. */
function allowedModels(c: Columns, config: PoolConfig, after: string): Uint8Array {
  const { models, mLlm } = c,
    allowed = new Uint8Array(models.length);
  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    allowed[i] =
      mLlm[i] &&
      !(config.labs?.length && !config.labs.includes(m.labId)) &&
      !(after && m.releaseDate && m.releaseDate < after)
        ? 1
        : 0;
  }
  return allowed;
}

type Base = ReturnType<typeof resolveBase>;
/** What every pool drawn from these benchmarks under these settings shares: each allowed variant's cells on all of them, and who resembles whom. A pool then copies its cells from here. */
function resolveBase(c: Columns, config: PoolConfig, benchmarks: Benchmark[], after: string) {
  const { variants, vIndex, vModel } = c,
    B = benchmarks.length,
    allowed = allowedModels(c, config, after);
  const only = config.onlyModels && new Set(config.onlyModels),
    column = new Map(benchmarks.map((b, i) => [c.benchIndex.get(b.id)!, i]));
  const pos = Int32Array.from(variants.keys()).filter(
      (p) =>
        vModel[p] >= 0 &&
        allowed[vModel[p]] &&
        !config.excludeModels?.includes(variants[p].modelId) &&
        (!only || only.has(variants[p].modelId)),
    ),
    A = pos.length;
  const placeOf = new Int32Array(variants.length);
  pos.forEach((p, a) => {
    placeOf[p] = a;
  });
  const any = new Uint8Array(A * B),
    { cell, raw, norm } = resolveCells(c, config, benchmarks, pos, A, false);
  for (let a = 0; a < A; a++) for (const [b, i] of column) if (lookup(c, b, vIndex[pos[a]]) >= 0) any[a * B + i] = 1;
  return {
    pos,
    likeness: likenessOf(c, pos, A, strictnessOf(config), true),
    /** Whether a benchmark is one of these, and whether a variant has a value on any of some of them. */
    has: (benches: Int32Array) => benches.every((b) => column.has(b)),
    pooled(benches: Int32Array, into: Int32Array): number {
      const cols = benches.map((b) => column.get(b)!);
      let P = 0;
      for (let a = 0; a < A; a++)
        for (let s = 0; s < cols.length; s++)
          if (any[a * B + cols[s]]) {
            into[P++] = pos[a];
            break;
          }
      return P;
    },
    cells(pooled: Int32Array, P: number, benches: Int32Array): ReturnType<typeof resolveCells> {
      const S = benches.length,
        cols = benches.map((b) => column.get(b)!),
        own = { cell: new Uint8Array(P * S), raw: new Float64Array(P * S), norm: new Float64Array(P * S) };
      for (let pp = 0, k = 0; pp < P; pp++) {
        const a0 = placeOf[pooled[pp]] * B;
        for (let s = 0; s < S; s++, k++) {
          const a = a0 + cols[s];
          own.cell[k] = cell[a];
          own.raw[k] = raw[a];
          own.norm[k] = norm[a];
        }
      }
      return {
        ...own,
        cellRow: undefined,
        cellBench: undefined,
        cellFactor: undefined,
        cellRoute: undefined,
        cellEvidence: undefined,
      };
    },
    /** Each pool position's place among the allowed variants, and back (-1: not in the pool). */
    members(pooled: Int32Array, P: number) {
      const at = new Int32Array(P),
        slot = new Int32Array(A).fill(-1);
      for (let pp = 0; pp < P; pp++) slot[(at[pp] = placeOf[pooled[pp]])] = pp;
      return { at, slot };
    },
  };
}

/**
 * Everything about an index that its weights do not decide: which variants are in the pool, their scores on each benchmark,
 * and (when asked) the peer estimates for missing ones. It holds numbers only: each result writes its own `BenchValue`s from them.
 */
function resolvePool(
  c: Columns,
  config: PoolConfig,
  benchmarks: Benchmark[],
  after: string,
  peerMethod: ViewOptions["peerMethod"],
  detail: boolean,
  reused: boolean,
  base?: Base,
) {
  const { variants, vIndex, vModel } = c;
  const S = benchmarks.length,
    strictness = strictnessOf(config);
  const shareBench = Int32Array.from(benchmarks, (b) => c.benchIndex.get(b.id)!);

  // pool: llm variants with at least one used benchmark value, passing filters
  const allowed = base ? undefined : allowedModels(c, config, after);
  const hidden = config.excludeModels?.length ? new Set(config.excludeModels) : undefined,
    only = config.onlyModels && new Set(config.onlyModels);
  const candidateModels = detail ? new Set<string>() : undefined;
  const pooled = new Int32Array(variants.length);
  let P = base ? base.pooled(shareBench, pooled) : 0;
  if (!base)
    for (let pos = 0; pos < variants.length; pos++) {
      const m = vModel[pos];
      if (m < 0 || !allowed![m]) continue;
      let any = false;
      for (let s = 0; s < S && !any; s++) any = lookup(c, shareBench[s], vIndex[pos]) >= 0;
      if (!any) continue;
      const modelId = variants[pos].modelId;
      candidateModels?.add(modelId);
      if (!hidden?.has(modelId) && (!only || only.has(modelId))) pooled[P++] = pos;
    }

  // Every cell: raw values per benchmark over the pool, then their normalizers.
  const n = S * P,
    keep = reused && n <= KEEP_CELLS ? KEEP_NUMBERS : 0;
  const { cell, raw, norm, cellRow, cellBench, cellFactor, cellRoute, cellEvidence } = base
    ? base.cells(pooled, P, shareBench)
    : resolveCells(c, config, benchmarks, pooled, P, detail);
  const observed = new Float64Array(n).fill(NaN);
  const normalizers = benchmarks.map((b, s) => {
    const values: number[] = [];
    for (let k = s; k < n; k += S) if (cell[k]) values.push(raw[k]);
    return makeNormalizer(b, values);
  });
  for (let s = 0; s < S; s++) {
    const f = normalizers[s];
    for (let k = s; k < n; k += S) {
      if (!cell[k]) continue;
      const factor = norm[k];
      norm[k] = clamp(f(raw[k]) * (factor === factor ? factor : 1), 0, 100);
      if (!(cell[k] & CELL_SUBSTITUTED)) observed[k] = norm[k];
    }
  }

  // Peer estimates. A missing cell has no observed value and no panel score of its own (either would have resolved), so what a
  // target shares with a peer does not depend on which benchmark is missing: it is worked out once per target.
  const needShared = strictness >= 75 ? 3 : strictness >= 50 ? 2 : 1,
    needObserved = strictness >= 50 ? 2 : 1;
  const likeness = base?.likeness ?? likenessOf(c, pooled, P, strictness, false),
    member = base?.members(pooled, P);
  // A target's peers in this pool, and where each is in its `Kin`.
  let peers: Int32Array | undefined,
    link: Int32Array,
    peerCount = 0,
    kin: Kin,
    mixShared: Int32Array,
    mixGap: Float64Array,
    mixOffset: Float64Array;
  let peersFor = -1,
    observedCount = 0;
  const targetObserved = new Int32Array(S);
  const preparePeers = (pp: number) => {
    if (!peers) {
      peers = new Int32Array(P);
      link = new Int32Array(P);
      mixShared = new Int32Array(P);
      mixGap = new Float64Array(P);
      mixOffset = new Float64Array(P);
    }
    peersFor = pp;
    peerCount = 0;
    kin = likeness.kinOf(member ? member.at[pp] : pp);
    for (let i = 0; i < kin.n; i++) {
      const q = member ? member.slot[kin.peers[i]] : kin.peers[i];
      if (q >= 0) {
        peers[peerCount] = q;
        link[peerCount++] = i;
      }
    }
    observedCount = 0;
    const t0 = pp * S;
    for (let s = 0; s < S; s++) if (observed[t0 + s] === observed[t0 + s]) targetObserved[observedCount++] = s;
    for (let i = 0; i < peerCount; i++) {
      const q0 = peers[i] * S;
      let d = 0,
        shared = 0,
        off = 0;
      for (let j = 0; j < observedCount; j++) {
        const s = targetObserved[j],
          x = observed[q0 + s];
        if (x !== x) continue;
        const tv = observed[t0 + s];
        d += Math.abs(tv - x);
        off += tv - x;
        shared++;
      }
      mixShared[i] = shared;
      mixGap[i] = d;
      mixOffset[i] = off;
    }
  };
  const mix = new Nearest(),
    byPanel = new Nearest(),
    near = new Nearest();
  let estimateValue = 0;
  /**
   * Peer estimate for a missing benchmark: the weighted average of up to two guesses.
   * Mix match: the k variants closest on the benchmarks in the mix, each shifted by the target's average offset on them.
   * Panel match (percent benchmarks, unless `peerMethod` is "mix"): the k variants whose scores are closest, as ratios, across every
   * benchmark both have; each is scaled by the median ratio. Restricted to a release window, price tier and other
   * models. The range is the spread between the donors' own guesses, never narrower than 1.5 points.
   */
  const estimate = (pp: number, s: number): boolean => {
    // Above moderate strictness a target needs real measured evidence of its own —
    // a single strong benchmark must not seed estimates across the whole mix.
    if (observedCount < needObserved) return false;
    const b = benchmarks[s],
      usePanel = peerMethod !== "mix" && b.unit === "percent" && b.higherIsBetter;
    if (usePanel) likeness.panel(kin);
    mix.n = byPanel.n = near.n = 0;
    for (let i = 0; i < peerCount; i++) {
      const q = peers![i],
        pv = observed[q * S + s];
      if (pv !== pv) continue;
      const shared = mixShared[i];
      // Shrink the peer offset by evidence: off/(n+1) applies half the gap on
      // one shared benchmark, converging to the full offset as evidence grows.
      if (shared >= needShared)
        mix.add(mixGap[i] / shared + (shared < 2 ? 10 : 0), pv + mixOffset[i] / (shared + 1), q);
      if (usePanel) {
        const x = kin.near[link[i]];
        if (x === x) near.add(x, 0, i);
      }
    }
    if (near.n) {
      const reach = near.n < DONORS ? Infinity : near.dist[DONORS - 1] + ROUNDING;
      for (let i = 0; i < peerCount; i++) {
        const k = link[i];
        if (!(kin.near[k] <= reach)) continue;
        const q = peers![i],
          pv = observed[q * S + s];
        if (pv !== pv) continue;
        if (kin.dist[k] !== kin.dist[k]) likeness.exact(kin, k);
        byPanel.add(kin.dist[k], pv * kin.ratio[k], q);
      }
    }
    if (!mix.n && !byPanel.n) return false;
    const methods = (mix.n ? 1 : 0) + (byPanel.n ? 1 : 0);
    let total = 0;
    total = weigh(mix, 1, methods, total);
    total = weigh(byPanel, 0.05, methods, total);
    estimateValue = clamp(total, 0, 100);
    return true;
  };
  // Peer estimates are worked out when a ranked row first needs one: weights decide which rows clear the coverage floor. Each is a
  // run of numbers in `kept`: the value, its range, how many donors, then each donor's pool position, value and weight, heaviest first.
  // `keptAt` says where a cell's run starts, -1 for no estimate and 0 for not worked out. Past `keep` a run is overwritten by the next.
  const kept: number[] = [0],
    keptAt = new Int32Array(keep ? n : 0);
  let end = 1;
  const keepEstimate = (): number => {
    const methods = (mix.n ? 1 : 0) + (byPanel.n ? 1 : 0),
      donors: { q: number; pred: number; weight: number }[] = [];
    let spread = 0;
    for (const [list, soft] of [
      [mix, 1],
      [byPanel, 0.05],
    ] as const) {
      let sum = 0;
      for (let i = 0; i < list.n; i++) sum += 1 / (soft + list.dist[i]);
      for (let i = 0; i < list.n; i++) {
        const q = list.peer[i],
          pred = list.pred[i],
          weight = 1 / (soft + list.dist[i]) / sum / methods,
          both = donors.find((d) => d.q === q);
        spread += weight * (pred - estimateValue) ** 2;
        // A donor both methods chose is one donor: the second guess, and both weights.
        if (both) {
          both.pred = pred;
          both.weight += weight;
        } else donors.push({ q, pred, weight });
      }
    }
    const half = Math.max(1.5, 1.5 * Math.sqrt(spread));
    let i = end;
    kept[i++] = estimateValue;
    kept[i++] = clamp(estimateValue - half, 0, 100);
    kept[i++] = clamp(estimateValue + half, 0, 100);
    kept[i++] = donors.length;
    for (const d of donors.sort((x, y) => y.weight - x.weight)) {
      kept[i++] = d.q;
      kept[i++] = d.pred;
      kept[i++] = d.weight;
    }
    return i;
  };
  /** Where in `kept` a missing cell's estimate is, or -1 when too few peers can give one. Read it before asking for the next. */
  const peerRun = (pp: number, s: number): number => {
    const k = pp * S + s;
    if (keep && keptAt[k]) return keptAt[k];
    if (peersFor !== pp) preparePeers(pp);
    if (!estimate(pp, s)) {
      if (keep) keptAt[k] = -1;
      return -1;
    }
    if (!detail) {
      if (end >= keep) {
        kept[0] = estimateValue;
        return 0;
      }
      kept[end] = estimateValue;
      return (keptAt[k] = end++);
    }
    const run = end,
      next = keepEstimate();
    if (next <= keep) {
      keptAt[k] = run;
      end = next;
    }
    return run;
  };
  /** A new `BenchValue` for a present cell, or for the estimate `peerRun` found. */
  const written = (pp: number, s: number, run?: number): BenchValue => {
    const k = pp * S + s,
      benchmarkId = benchmarks[s].id;
    if (run !== undefined) {
      const donors: PeerDonor[] = [];
      for (let d = 0, i = run + 4; d < kept[run + 3]; d++, i += 3)
        donors.push({ variantId: variants[pooled[kept[i]]].id, value: kept[i + 1], weight: kept[i + 2] });
      return {
        benchmarkId,
        value: kept[run],
        estimated: true,
        estimateKind: "peer",
        estimateRange: [kept[run + 1], kept[run + 2]],
        donors,
      };
    }
    return benchValue(
      c,
      benchmarkId,
      cell[k],
      norm[k],
      raw[k],
      cellRow![k],
      cellBench![k],
      cellFactor![k],
      cellRoute!.get(k),
      cellEvidence!.get(k),
      variants[pooled[pp]].id,
    );
  };
  return {
    keep,
    P,
    pooled,
    shareBench,
    cell,
    raw,
    norm,
    observed,
    cellRow,
    candidateModelIds: candidateModels ? [...candidateModels] : [],
    kept,
    peerRun,
    written,
  };
}

/** `brief`: without a full `detail`, the models whose rows still say what each benchmark gave them (the value, and whether it is an estimate). */
function rankVariants(
  c: Columns,
  config: IndexConfig,
  shares: IndexResult["benchmarks"],
  pool: Pool,
  view: ViewOptions,
  detail?: Detail,
  brief?: Set<string>,
): RankedVariant[] {
  const { nb, at, value, variants, models, vIndex, vModel } = c;
  const S = shares.length,
    strictness = strictnessOf(config),
    shareOf = Float64Array.from(shares, (s) => s.share);
  const { P, pooled, shareBench, cell, raw, norm, observed, cellRow, candidateModelIds, kept, peerRun, written } = pool;
  if (detail) detail.candidateModelIds = [...candidateModelIds];

  // A scoring method other than the average fits its curves once, over the pool. The default path never gets here.
  const scoreBy =
    config.scoring && P
      ? methodScorer(config.scoring, { c, P, S, pooled, shareBench, shareOf, cell, norm, observed })
      : undefined;
  if (scoreBy && detail) detail.fit = scoreBy.fit;

  // eligibility: explicit required gates first, then the measured-coverage floor —
  // a variant is ranked only when observed or effort-substituted values cover at
  // least strictness% of the index's weight. Peer-estimated values do not count.
  const ranked: RankedVariant[] = [];
  // SI is already a published capability score, not a percentage. Keep normalized cells for
  // mixed weights and alternate scoring methods, and the original units for SI on its own.
  const useSI = publishedSI(config);
  const floor = minMeasuredShare(config);
  const speedBench = c.benchIndex.get(SPEED_BENCHMARK);
  for (let pp = 0; pp < P; pp++) {
    const pos = pooled[pp],
      v = variants[pos],
      t0 = pp * S,
      vi = vIndex[pos];
    let measured = 0,
      missingRequired = false;
    for (let s = 0; s < S; s++) {
      const f = cell[t0 + s];
      if (f && (!(f & CELL_SUBSTITUTED) || f & CELL_EFFORT)) measured += shareOf[s];
      if (!f && shares[s].required) missingRequired = true;
    }
    const measuredShare = measured / 100;
    if (missingRequired) {
      detail?.excluded.push({
        variant: v,
        model: models[vModel[pos]],
        missing: shares.filter((x, s) => x.required && !cell[t0 + s]).map((x) => x.benchmark.id),
        reason: "required",
        measuredShare,
      });
      continue;
    }
    if (measuredShare < floor - 1e-9) {
      detail?.excluded.push({
        variant: v,
        model: models[vModel[pos]],
        missing: shares
          .filter((_, s) => {
            const f = cell[t0 + s];
            return !(f && (!(f & CELL_SUBSTITUTED) || f & CELL_EFFORT));
          })
          .map((x) => x.benchmark.id),
        reason: "coverage",
        measuredShare,
      });
      continue;
    }

    const values: BenchValue[] = [],
      short = brief?.has(v.modelId);
    let num = 0,
      den = 0,
      covered = 0;
    for (let s = 0; s < S; s++) {
      const k = t0 + s,
        f = cell[k],
        share = shareOf[s];
      if (f) {
        if (detail) values.push(written(pp, s));
        else if (short)
          values.push({ benchmarkId: shares[s].benchmark.id, value: norm[k], estimated: (f & CELL_SUBSTITUTED) !== 0 });
        num += norm[k] * share;
        den += share;
        if (!(f & CELL_SUBSTITUTED)) covered += share;
        continue;
      }
      if (!config.estimateMissing || strictness === 100) continue; // renormalize: just skip
      const run = peerRun(pp, s);
      if (run < 0) continue;
      if (detail) values.push(written(pp, s, run));
      else if (short)
        values.push({ benchmarkId: shares[s].benchmark.id, value: kept[run], estimated: true, estimateKind: "peer" });
      num += kept[run] * share;
      den += share;
    }
    if (den <= 0) continue;
    const model = models[vModel[pos]];
    const coverage = Math.min(1, Math.round(covered * 1e4) / 1e6);
    let score = useSI ? raw[t0] : num / den,
      method: MethodScore | undefined;
    if (scoreBy) {
      const m = scoreBy(pp);
      method = { method: config.scoring!, average: score, range: m.range, theta: m.theta, se: m.se, used: m.used };
      score = m.score;
    }
    if (!detail) {
      ranked.push({
        variant: v,
        model,
        score,
        coverage,
        measuredShare,
        values,
        onFrontier: false,
        rank: 0,
        ...(method ? { method } : {}),
      });
      continue;
    }
    const measuredCost = detail.costData.get(v.id);
    // Preserve AA's mix-weighted cost when every selected benchmark publishes it.
    let weightedAaCost: number | undefined;
    if (!view.costBenchmark && detail.costSource === "aa") {
      weightedAaCost = 0;
      for (let s = 0; s < S; s++) {
        const r = at[vi * nb + shareBench[s]],
          o = r >= 0 ? c.rows[r] : undefined;
        if (!(o?.sourceModelId && o.costUsd != null && Number.isFinite(o.costUsd) && o.costUsd >= 0)) {
          weightedAaCost = undefined;
          break;
        }
        weightedAaCost += (o.costUsd * shareOf[s]) / 100;
      }
    }
    const viewCost = view.costBenchmark ? c.bench[c.benchIndex.get(view.costBenchmark) ?? -1] : undefined;
    let cost =
      weightedAaCost != null
        ? { usd: weightedAaCost, source: "AA measured task costs, weighted by this mix" }
        : measuredCost
          ? {
              usd: measuredCost.value,
              source:
                (view.costBenchmark
                  ? `${viewCost?.name ?? view.costBenchmark} · measured cost per task`
                  : taskMetricDescription(detail.costSource, "cost")) +
                (measuredCost.observation.harness ? ` · ${measuredCost.observation.harness}` : ""),
            }
          : undefined;
    // Subscription basis: the measured API cost scaled by the share of API price the plan works out to.
    // Models without a first-party plan keep their API cost — that is what they cost to use.
    // Limit resets (src/data/plan-resets.ts) give the plan's subscribers extra usage, so its share of API price falls by that factor.
    // They refill the lab's own plans only, never a reseller's (Devin, Droid).
    // A Claude Fable grant refills Fable's own cap, so Fable 5.2 gets its own (larger) boost (resetBoostFor).
    // A free tier needs no token measurement. A paid plan still needs the selected source's cost.
    const offer = detail.plans?.get(model.id);
    const listed = cost || offer?.ratio === 0 ? offer : undefined;
    const reset =
        listed && listed.ratio > 0 && isOwnPlan(model.labId, listed.plan)
          ? detail.resetBoosts?.get(model.labId)
          : undefined,
      boost = resetBoostFor(reset, model.id);
    const plan =
      listed && boost > 1
        ? {
            ...listed,
            ratio: listed.ratio / boost,
            ...(listed.aaCostRatio ? { aaCostRatio: listed.aaCostRatio / boost } : {}),
          }
        : listed;
    if (cost && plan) {
      cost.usd *= (!view.costBenchmark && detail.costSource === "aa" ? plan.aaCostRatio : undefined) ?? plan.ratio;
      cost.source +=
        plan.ratio === 0
          ? ` · free on ${plan.plan}`
          : ` · ${plan.plan}, ${subscriptionShare(plan.ratio)} of API price at full use${reset && boost > 1 ? `, with ${reset.resets} limit reset${reset.resets === 1 ? "" : "s"} in 30 days${reset.banked ? ` (${reset.banked} banked)` : ""}` : ""}${plan.promo ? `, ${plan.promo.multiple}x usage to ${promoEnd(plan.promo)}` : ""}`;
    } else if (plan?.ratio === 0) cost = { usd: 0, source: `Free on ${plan.plan}` };
    const fit = useSI ? fittedEffort(c.rows[cellRow![t0]]) : undefined;
    const only = S === 1 ? at[vi * nb + shareBench[0]] : -1,
      guessed =
        only >= 0 && (c.flags[only] & ROW_NOTE_ESTIMATED) !== 0 && AUTHOR_ESTIMATE.test(c.rows[only].note ?? "");
    const speedRow = speedBench === undefined ? -1 : at[vi * nb + speedBench];
    ranked.push({
      variant: v,
      model,
      score,
      ...(method ? { method } : {}),
      ...(useSI ? { eciScale: true } : {}),
      ...(fit ? { effortFit: fit } : {}),
      ...(guessed ? { authorEstimate: true as const } : {}),
      coverage,
      measuredShare,
      values,
      mixedEfforts: values.some((value) => value.estimateKind === "effort"),
      costUsd: cost?.usd,
      costSource: cost?.source,
      costPlan: plan || undefined,
      speed: speedRow >= 0 && value[speedRow] > 0 ? value[speedRow] : undefined,
      onFrontier: false,
      rank: 0,
    });
  }
  return ranked;
}

/** How a source notes a score its benchmark's author estimated (SiliconVal's other efforts, LLM2014's "~Estimated" rows). */
export const AUTHOR_ESTIMATE = /\bestimated by the author\b/;

function fittedEffort(o: Observation): RankedVariant["effortFit"] {
  const e = o.details?.priorsEstimate as NonNullable<Snapshot["estimates"]>[number] | undefined;
  return e?.estimateKind === "effort-fit" ? { pairs: e.pairs ?? 0, range: e.range } : undefined;
}

/** A resolved cell as the charts and the model detail read it. */
function benchValue(
  c: Columns,
  benchmarkId: string,
  f: number,
  normalized: number,
  raw: number,
  row: number,
  from: number,
  factor: number,
  route: EstimationRoute | undefined,
  evidence: string[] | undefined,
  variantId: string,
): BenchValue {
  const o = c.rows[row],
    explicit = o.details?.priorsEstimate as
      { sourceBenchmarkId?: string; sourceVariantId?: string; evidence?: string[] } | undefined;
  const estimated = (f & CELL_ESTIMATED) !== 0,
    rf = c.flags[row],
    substituted = factor === factor; // only another effort's score is converted
  const kind: BenchValue["estimateKind"] = estimated
    ? rf & ROW_EFFORT
      ? "effort"
      : rf & ROW_PERFORMANCE
        ? "performance"
        : "calibrated-fallback"
    : substituted
      ? "effort"
      : undefined;
  const found = route
    ? [
        route.evidenceId,
        ...(route.variantFactors?.[variantId] == null ? [] : ["Release-specific paired calibration"]),
        ...(route.pairedCount == null ? [] : [`${route.pairedCount} paired configurations`]),
      ]
    : substituted
      ? undefined
      : (explicit?.evidence ??
        (rf & ROW_ASSUMED_TOP ? ["Real Index Top-effort assumption; native effort not published"] : undefined));
  return {
    benchmarkId,
    from: explicit?.sourceBenchmarkId ?? c.benchIds[from],
    sourceVariantId: explicit?.sourceVariantId ?? o.variantId,
    sourceUrl: o.sourceUrl,
    substituted: (f & CELL_SUBSTITUTED) !== 0,
    estimateKind: kind,
    ...(factor === factor ? { effortFactor: factor } : {}),
    evidence: evidence ? evidence.slice() : found ? found.slice() : [],
    value: normalized,
    ...(explicit || kind === "calibrated-fallback" ? {} : { raw }),
    estimated: (f & CELL_SUBSTITUTED) !== 0,
  };
}

/** Pareto frontier over (cost asc, score): a point is on the frontier if no cheaper point scores >= it. */
export function markFrontier(ranked: RankedVariant[]) {
  const pts = ranked.filter((r) => r.costUsd != null).sort((a, b) => a.costUsd! - b.costUsd! || b.score - a.score);
  let best = -Infinity;
  for (const p of pts) {
    p.onFrontier = p.score > best;
    if (p.onFrontier) best = p.score;
  }
}
