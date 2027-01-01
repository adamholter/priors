/**
 * Priors data contract. Everything the site renders comes from one immutable Snapshot
 * produced by the local scraper pipeline (scripts/scrape). Scrapers emit RawRows with the
 * label strings they saw; normalization into canonical models/variants happens centrally.
 */

export type Effort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max" | "persistent" | "default";
export const EFFORT_ORDER: Effort[] = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "persistent"];

export interface Lab {
  id: string; // "anthropic"
  name: string; // "Anthropic"
  color: string; // hex, muted for bone background
}

export interface Model {
  id: string; // canonical slug, e.g. "claude-opus-4.8"
  name: string; // display, e.g. "Opus 4.8"
  labId: string;
  releaseDate?: string; // ISO date, used for gap estimation peers
  priceTier?: "frontier" | "mid" | "small"; // used for gap estimation peers
  kind: "llm" | "image" | "video" | "audio" | "other"; // only llm is ranked
  reasoning: boolean; // has reasoning-effort variants anywhere
  aliases: string[]; // lowercase raw labels seen across sources
  /** Weights are downloadable (any license). Undefined when no source says and no rule applies. */
  openWeights?: boolean;
  /** Total and active parameters in billions, when a source publishes them. */
  paramsB?: number;
  activeParamsB?: number;
  /** Set when the count needs saying what it is, such as a lab's backbone figure that the published files exceed. */
  paramsNote?: string;
}

export interface Variant {
  id: string; // `${modelId}@${effort}`
  modelId: string;
  effort: Effort;
  configuration?: string;
  sourceModel?: { id: string; slug: string; name: string; url: string; metadata?: Record<string, unknown> };
  /** Complete source lineage when several publishers refer to the same model and effort. */
  sourceModels?: NonNullable<Variant["sourceModel"]>[];
  /** Old source-scoped IDs accepted by saved highlights and links. */
  aliases?: string[];
  /** AA lists this as the effort the lab's API uses by default. AA lists leading models only, so unset does not mean it is not the default. */
  apiDefaultEffort?: boolean;
}

/** Onboarding lineup-fit focus preset. Stored on IndexConfig; ranking ignores it. */
export type FocusId = "capabilities" | "knowledge" | "problem-solving" | "general";
export const FOCUS_IDS: FocusId[] = ["capabilities", "knowledge", "problem-solving", "general"];

export type BenchmarkUnit = "percent" | "score" | "elo" | "usd" | "seconds" | "count";
/** What a benchmark tests; names and order are in categories.ts. */
export type BenchmarkCategory =
  | "coding"
  | "agentic"
  | "professional"
  | "science"
  | "math"
  | "reasoning"
  | "games"
  | "knowledge"
  | "vision"
  | "long-context"
  | "creative"
  | "behavior"
  | "safety"
  | "multilingual"
  | "preference"
  | "composite"
  | "speed"
  | "cost"
  | "reliability"
  | "other";

export interface Benchmark {
  id: string; // "frontierswe-v2"
  name: string; // "FrontierSWE v2"
  shortName?: string;
  sourceId: string; // scraper that produced it
  url: string; // canonical public page
  description: string; // one or two sentences, what it measures
  /** The value is the model's best across settings ("best-measured") or its average over them ("averaged"), not one effort: the row sits on a variant so it can join others, but must not be read as that effort. */
  effortBasis?: "best-measured" | "averaged";
  /** The publisher's version label ("1.5"), when the source can read one. A change splits the benchmark (scripts/scrape/version-splits.ts). */
  version?: string;
  /** Date the publisher last updated this benchmark's results, when published. */
  lastUpdated?: string; // YYYY-MM-DD; distinct from benchmark release and scrape dates
  /** YYYY-MM-DD: the last date the publisher updated this while its sibling boards kept going. The rows are its final values, not current ones. */
  stoppedPublishing?: string;
  /** How quickly it has scored new models since Priors began watching it (`src/data/new-models.ts`), set by the snapshot build. Absent with too few new models to tell. */
  newModels?: { of: number; added: number; medianDays?: number; score: number };
  /** A line the board page shows under the description about results it does not have yet (models the publisher has not run this way). */
  notice?: string;
  /** Fixed source-defined scale; independent of which models the user filters. */
  normalization?: { kind: "linear"; min: number; max: number };
  unit: BenchmarkUnit;
  higherIsBetter: boolean;
  /** The main thing it tests: where pickers and charts group it. */
  category: BenchmarkCategory;
  /** Every category it sits in, main one first (a physics agent benchmark is science and agentic). Absent in older snapshots: read through `categoriesOf`. */
  categories?: BenchmarkCategory[];
  /** Logical-benchmark policy. "fallback": prefer this benchmark, fall back to `fallbackTo` for
   *  models missing here (DeepSWE 1.1 -> 1). "fresh": a new version is a new benchmark; older
   *  versions stay only for time travel. */
  versionPolicy?: { kind: "fallback"; fallbackTo: string } | { kind: "fresh"; supersedes?: string };
  /** Explicit score-space conversions for related benchmarks, in preference order.
   * Factors must come from recorded paired calibration evidence. */
  estimationRoutes?: {
    sourceId: string;
    factor: number;
    /** Frozen release-specific ratios, keyed by canonical variant identity. */
    variantFactors?: Record<string, number>;
    method: "paired-average" | "manual";
    pairedCount?: number;
    evidenceId: string;
  }[];
  /** Sub-splits or advanced knobs a user may expose; UI hides these by default. */
  advanced?: { id: string; name: string }[];
  /** Another view of the benchmark with this id (a category, prompt or subset): the picker lists the main one and offers this through its settings. */
  variantOf?: string;
  /** What the variant is called next to its main benchmark ("Coding", "Simple prompt"). */
  variantLabel?: string;
  /** True when it's a proxy (e.g. token price) rather than a measured quantity. */
  proxy?: boolean;
  /** A composite's published make-up: weight (percent) of each benchmark in this snapshot it averages, as the publisher weights them. */
  components?: Record<string, number>;
  /** Suggested default weight in the "General" starter index (0 = present but off). */
  defaultWeight?: number;
  /** Included in the coverage-based default index if coverage of relevant models is high. */
  eligibleForDefault?: boolean;
}

export interface Observation {
  benchmarkId: string;
  variantId: string;
  value: number; // in benchmark unit
  ci?: [number, number]; // confidence interval if published
  /** Measured run economics when the benchmark publishes them. */
  costUsd?: number; // cost per task/run, NOT token price
  outputTokens?: number;
  steps?: number;
  durationSec?: number;
  harness?: string; // e.g. "claude-code", "codex-cli", AA's harness name
  observedAt: string; // ISO datetime when scraped
  sourceUrl: string;
  sourceModelId?: string;
  details?: Record<string, unknown>;
  rank?: number; // as shown by the source, if any
  note?: string;
}

/** One limit reset a lab gave its subscribers: everyone's weekly allowance refilled early. `banked` is a reset saved to use later, `both` a reset that also banked one. */
export interface PlanResetEvent {
  at: string;
  kind: "reset" | "banked" | "both";
  /** Who got it, when the source says ("all", "Max"). */ scope?: string;
  url?: string;
  /** A banked reset that refills one model's limit only. "fable": Claude's Fable 5.2 grant, which restores the Fable usage on the weekly meter (at most half the week) and refills Fable's own cap; accounts hold 1 to 3 by paid tenure. */
  refills?: "fable";
}
/** A lab's reset history (`src/data/plan-resets.ts` turns it into a plan-price adjustment). Not a benchmark: it prices plans, it never ranks. */
export interface PlanResets {
  labId: string;
  plan: string;
  source: string;
  url: string;
  events: PlanResetEvent[];
  promos?: PlanPromo[];
}
/** A stated period when a plan's usage goes further: `multiple` 2 is usage counting half toward the limits. */
export interface PlanPromo {
  from: string;
  until: string;
  multiple: number;
  scope?: string;
  url: string;
}

/** A way to run the same model faster or cheaper than standard. Same model, same scores: only cost and speed change. */
export type SpeedTierId = "flex" | "fast" | "ultrafast";
/** What one model's tier costs and how fast it runs, against that model's own standard tier (`scripts/scrape/speed-tiers.ts`). */
export interface SpeedTierRate {
  modelId: string;
  tier: SpeedTierId;
  /** Tier list price ÷ standard list price, on the API. */
  priceMultiple: number;
  /** Tier output speed ÷ standard output speed, as measured. Absent when nobody has measured this tier. */
  speedMultiple?: number;
  /** Who measured `speedMultiple`, and on what. */
  speedSource?: string;
  /** Share of the source's requests to this tier that failed, 0 to 1, when it says. */
  errorRate?: number;
}
/** A tier a lab's subscription covers, and how fast it spends the allowance against standard. A tier with no row here is billed at API rates whatever plan you hold. */
export interface SpeedTierPlanRate {
  labId: string;
  /** The model this rate is for. Absent in snapshots up to January 1, 2027, which kept one rate for all of a lab's models. */
  modelId?: string;
  tier: SpeedTierId;
  usageMultiple: number;
  /** The smallest plan that has it. Absent: every plan does. */
  plan?: string;
  /** The plans above `plan` that have it too. */
  higherPlans?: string[];
  source: string;
}
export interface SpeedTierData {
  rates: SpeedTierRate[];
  planRates: SpeedTierPlanRate[];
}

/** Time-series for benchmarks like VendingBench 2 (balance over time). */
export interface Series {
  benchmarkId: string;
  variantId: string;
  x: number[]; // step / day index
  y: number[];
  xLabel: string;
  yLabel: string;
  sourceUrl: string;
}

export interface SourceRun {
  sourceId: string;
  status: "ok" | "partial" | "failed";
  fetchedAt: string;
  rowCount: number;
  unknownLabels: string[]; // labels that could not be normalized; excluded from ranking
  rawPath: string; // local path of raw artifact for audit/reparse
  error?: string;
  /** A failed source: when it first failed in the current run of failures (ISO date or datetime). Its benchmarks show the last results it gave, and their pages say since when. */
  failingSince?: string;
}

export interface Snapshot {
  version: 1;
  date: string; // YYYY-MM-DD
  generatedAt: string;
  labs: Lab[];
  models: Model[];
  variants: Variant[];
  benchmarks: Benchmark[];
  observations: Observation[];
  /** Explicit normalized estimates, kept separate so they cannot masquerade as measurements. */
  estimates?: {
    benchmarkId: string;
    variantId: string;
    value: number;
    /** "effort-fit": a published per-model score refitted at one reasoning effort (`scripts/scrape/si-efforts.ts`), from `pairs` benchmarks, with its 90% `range`. "author": the benchmark's own author estimated it (`RawRow.estimated`); `evidence` says how. */
    estimateKind: "scaled" | "cross-effort" | "performance" | "effort-fit" | "author";
    /** "author" only: what the author estimates one task costs and takes. */
    costUsd?: number;
    durationSec?: number;
    pairs?: number;
    range?: [number, number];
    sourceBenchmarkId?: string;
    sourceVariantId?: string;
    sourceUrl?: string;
    evidence: string[];
  }[];
  series: Series[];
  /** Limit resets per lab, from the scrape job. Absent in snapshots from before it existed. */
  planResets?: PlanResets[];
  /** Fast, Ultrafast and Flex prices and speeds, from the scrape job. Absent in snapshots from before it existed. */
  speedTiers?: SpeedTierData;
  sources: SourceRun[];
}

/* ------------------------------------------------------------------ */
/* Scraper contract                                                    */
/* ------------------------------------------------------------------ */

/** A single scraped row before normalization. The scraper never guesses canonical ids. */
export interface RawRow {
  benchmarkId: string;
  /** Authoritative structured source identity, bypassing heuristic label matching. */
  identity?: {
    modelId: string;
    modelName: string;
    labId: string;
    effort: Effort;
    variantId: string;
    configuration?: string;
    sourceModelId: string;
    sourceSlug: string;
  };
  modelMetadata?: Record<string, unknown>;
  sourceModelId?: string;
  details?: Record<string, unknown>;
  /** Exactly the model label the source shows, including any effort/thinking suffix. */
  modelLabel: string;
  /** Effort if the source shows it separately (e.g. DeepSWE's "[xhigh]"). Leave undefined if unknown. */
  effort?: string;
  /**
   * The source states no effort for this row and its label carries none either: file it under "default" instead of
   * the model's highest effort seen elsewhere (the build's guess for sources that list one row per model). For
   * sources that can hold several of a model's efforts under one bare name (Boggs' dashboard), where that guess
   * put a high-effort score on max.
   */
  effortUnstated?: boolean;
  /**
   * The benchmark's author estimated this result instead of running it. It goes to the snapshot's `estimates`, not its observations:
   * the benchmark's own page draws it, marked, and nothing else counts it as a measurement. `note` says how it was estimated.
   */
  estimated?: true;
  value: number;
  ci?: [number, number];
  costUsd?: number;
  outputTokens?: number;
  steps?: number;
  durationSec?: number;
  harness?: string;
  rank?: number;
  sourceUrl: string;
  note?: string;
  /** Optional lab hint from the source (e.g. provider column). */
  labHint?: string;
  /** Optional release date hint from the source. */
  releaseDateHint?: string;
}

export interface RawSeries {
  benchmarkId: string;
  modelLabel: string;
  effort?: string;
  x: number[];
  y: number[];
  xLabel: string;
  yLabel: string;
  sourceUrl: string;
}

/** A benchmark's place on the Singularity Index scale: a model of capability `c` is expected to score 1 / (1 + e^(-slope × (c - difficulty))) of `scaleMax`. `weight` is its say in a model's fit. */
export interface ScoreCurve {
  benchmarkId: string;
  slope: number;
  difficulty: number;
  scaleMax: number;
  weight: number;
}

export interface ScrapeResult {
  benchmarks: Benchmark[]; // definitions this source owns (may be several)
  rows: RawRow[];
  series?: RawSeries[];
  /** Any extra per-model metadata the source exposes (AA: speed, price, release dates). */
  modelMeta?: {
    modelLabel: string;
    labHint?: string;
    releaseDateHint?: string;
    kind?: Model["kind"];
    identity?: RawRow["identity"];
    modelMetadata?: Record<string, unknown>;
  }[];
  /** Whether each model's weights are open, where the source records it (Epoch ECI, Benchmark Heaven). */
  modelFlags?: { modelLabel: string; labHint?: string; openWeights: boolean }[];
  /** The curves behind a published index, so the build can score each reasoning effort the same way (`scripts/scrape/si-efforts.ts`). */
  scoreCurves?: ScoreCurve[];
  /** Raw artifacts to persist for audit (filename -> content). */
  raw: Record<string, string>;
  /** Free-form notes for the run log. */
  notes?: string[];
  /** Benchmarks the publisher has added that this source does not read yet. Logged as NEW_BENCHMARK
   *  lines; the scheduled job turns each new one into a notification. Never a failure. */
  discoveries?: string[];
}

export interface ScrapeContext {
  /** Fetch with sane defaults, retries, and a browser-like UA. */
  fetchText(url: string, init?: RequestInit): Promise<string>;
  fetchJson<T = unknown>(url: string, init?: RequestInit): Promise<T>;
  /** Render a page in headless Chromium and return the HTML after network idle, or run a callback. */
  /** `waitUntil` defaults to "networkidle"; pass "domcontentloaded" for pages that never go idle. `record: false` leaves what the
   *  page loads out of the run's recording (and skips waiting for its bodies): for pages the source's `watchUrls` leaves out anyway. */
  withPage<T>(
    url: string,
    fn: (page: import("playwright").Page) => Promise<T>,
    opts?: { waitUntil?: "load" | "domcontentloaded" | "networkidle"; record?: boolean },
  ): Promise<T>;
  now: string;
  log(msg: string): void;
}

export interface Source {
  id: string;
  name: string;
  url: string;
  /** Must discover new models automatically; never hardcode result rows. */
  scrape(ctx: ScrapeContext): Promise<ScrapeResult>;
  /**
   * How the scheduled job decides whether to scrape this source again (scripts/scrape/job.ts). By default it asks every
   * address the source read last time whether it changed. These narrow or replace that:
   *   watch      ask these addresses instead: a cheap signal for a source that is costly to read (a count, a feed, a
   *              repository's last commit). `strip` is a regular expression removed from the body before it is compared.
   *              `lag` says the signal moves before the source does (a repository its site is deployed from): the
   *              source is then read with the next sweep, not at once.
   *   watchUrls  of the addresses it read, only those matching decide (a browser page loads much that does not matter).
   *   live       its results move on every scrape (live stats, votes): it is scraped with each routine batch instead.
   *   strip      a regular expression for parts of its pages that differ on every load and carry no score (a token made
   *              for each visit, the moment the page was rendered): its pages are compared without them.
   */
  watch?: { url: string; strip?: string; lag?: boolean }[];
  watchUrls?: RegExp;
  live?: boolean;
  strip?: string;
}
