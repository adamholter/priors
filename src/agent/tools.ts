/**
 * Tools the mix-adjustment agent can call. Each takes JSON arguments from the model, resolves model and
 * benchmark names against the snapshot, runs real engine code, and returns compact JSON the model can
 * reason over. All mixes are judged against `original` (the user's mix when the request arrived).
 */
import { categoriesOf } from "@/data/categories";
import type { Snapshot } from "../data/types";
import { computeIndex, PAGE_VIEW, type IndexConfig } from "../engine";
import { fitPriors } from "../onboarding/optimizer";
import { giveWay } from "../lib/give-way";
import { mixEfforts } from "../lib/mix-efforts";
import { benchmarkQuality } from "../onboarding/quality";
import { FOCUS_IDS, type FocusId } from "../onboarding/focus";
import { norm, resolveBenchmark, resolveLab, resolveModel, resolveVariant } from "./resolve";
import { DataView } from "./data";
import { makeChart, queryData, specOf, type DataArgs } from "./charts";
import type { AnswerChart } from "../lib/answer-chart";
import { THEME_CHOICES, themeById } from "../lib/page-presets";
import { compactVisibility, hiddenIds } from "../lib/model-visibility";
import { compareModels } from "./compare";
import {
  benchmarksFor,
  distance,
  exactRanking,
  explainModel,
  mixMetrics,
  solveEdit,
  toShares,
  toWeights,
  qualityOf,
  churn,
  type Goal,
  type Move,
} from "./solver";

export type Proposal = {
  weights: Record<string, number>;
  required: string[];
  summary: string;
  question?: string;
  suggestions: string[];
};
export type ThemeMode = "system" | "light" | "dark";
/** Where the user is and how it looks, sent with each request. */
export type ViewState = { page: "builder" | "page"; theme: string; mode: ThemeMode };
export type ToolContext = {
  snapshot: Snapshot;
  original: IndexConfig;
  proposal?: Proposal;
  warned?: boolean;
  view?: ViewState;
  data?: DataView;
  /** `original`'s ranking, which every mix described this turn is compared with. */
  before?: ReturnType<typeof exactRanking>["rows"];
  /** Charts built this turn, referenced from the reply as [[chart:N]] (1-based). */
  charts: AnswerChart[];
  /** Highlight list to apply (model or variant ids), when the agent changed it. */
  highlight?: string[];
  /** Which models the charts show, when the agent changed it (the hide list the index stores). */
  visibility?: { excludeModels?: string[] };
  theme?: { id?: string; mode?: ThemeMode };
  /** Mixes the solver or fitter returned: already checked for new entrants, so propose takes them as they are. */
  vetted?: Record<string, number>[];
  /** The last solve_edit found no mix that meets what was asked, so propose must not present a near miss as a success. */
  unmet?: boolean;
};
const dataOf = (ctx: ToolContext) => (ctx.data ??= new DataView(ctx.snapshot, ctx.original));

/** When `name` is a lab (not also a model's own name), that lab's models in the user's top 10, in rank order; otherwise undefined. */
function labModels(ctx: ToolContext, name: string): string[] | undefined {
  const { snapshot } = ctx,
    lab = resolveLab(snapshot, name);
  if (!lab || snapshot.models.some((m) => m.kind === "llm" && norm(m.name) === norm(name))) return undefined;
  const view = dataOf(ctx);
  return [...view.bestRank.keys()]
    .filter((id) => snapshot.models.find((m) => m.id === id)?.labId === lab && (view.bestRank.get(id) ?? 99) <= 10)
    .map((id) => snapshot.models.find((m) => m.id === id)!.name);
}

/** Lab display name for a model id, so the agent knows Fable is a Claude model and Sol a GPT one. */
const labName = (snapshot: Snapshot, modelId: string) => {
  const labId = snapshot.models.find((m) => m.id === modelId)?.labId;
  return snapshot.labs.find((l) => l.id === labId)?.name ?? labId;
};
const benchName = (snapshot: Snapshot, id: string) => {
  const b = snapshot.benchmarks.find((x) => x.id === id);
  return b?.shortName ?? b?.name ?? id;
};

/** A mix's description: shares, metrics, and the ranking with movement versus the original. */
export function describe(ctx: ToolContext, weights: Record<string, number>, top = 20) {
  const { snapshot, original } = ctx,
    q = qualityOf(snapshot);
  const shares = toShares(weights),
    cfg = mixEfforts(original, { ...original, weights, required: original.required.filter((id) => weights[id]) });
  const before = (ctx.before ??= exactRanking(snapshot, original).rows),
    after = exactRanking(snapshot, cfg).rows;
  const was = new Map(before.map((r, i) => [r.modelId, i + 1]));
  const m = mixMetrics(snapshot, shares);
  return {
    benchmarks: Object.entries(shares)
      .sort((a, b) => b[1] - a[1])
      .map(([id, s]) => ({
        id,
        name: benchName(snapshot, id),
        share: +(s * 100).toFixed(1),
        was: +((toShares(original.weights)[id] ?? 0) * 100).toFixed(1),
        quality: Math.round(q.get(id) ?? 50),
      })),
    metrics: {
      count: m.count,
      effective: +m.effective.toFixed(1),
      largest: +(m.largest * 100).toFixed(1),
      smallest: +(m.smallest * 100).toFixed(1),
      outsideSoftBand: +m.outsideBand.toFixed(1),
      quality: Math.round(m.quality),
      complexity: +m.complexity.toFixed(1),
    },
    removed: Object.entries(toShares(original.weights))
      .filter(([id]) => !shares[id])
      .map(([id, s]) => ({ id, name: benchName(snapshot, id), was: +(s * 100).toFixed(1) })),
    movedFromOriginal: +(distance(toShares(original.weights), shares) * 100).toFixed(1),
    churn: +churn(
      before.map((r) => r.modelId),
      after.map((r) => r.modelId),
      new Set(),
    ).toFixed(1),
    ranking: after
      .slice(0, top)
      .map((r, i) => ({
        rank: i + 1,
        model: r.name,
        lab: labName(snapshot, r.modelId),
        score: +r.score.toFixed(1),
        was: was.get(r.modelId) ?? null,
      })),
  };
}

/** Weights by benchmark name or id; `pin` fixes some shares exactly and scales the rest into what's left. */
function cleanWeights(
  snapshot: Snapshot,
  raw: Record<string, unknown>,
  pinRaw?: Record<string, unknown>,
  inMix?: Record<string, number>,
): { weights: Record<string, number>; unknown: string[] } {
  const read = (obj: Record<string, unknown> | undefined) => {
    const out: Record<string, number> = {};
    for (const [name, w] of Object.entries(obj ?? {})) {
      const id = resolveBenchmark(snapshot, name, inMix),
        v = Number(w);
      if (!id) {
        unknown.push(name);
        continue;
      }
      if (Number.isFinite(v) && v > 0) out[id] = (out[id] ?? 0) + v;
    }
    return out;
  };
  const unknown: string[] = [],
    pin = read(pinRaw);
  // Pinning alone means "this share, the rest of my mix as it is".
  const weights = Object.keys(raw ?? {}).length || !Object.keys(pin).length ? read(raw) : { ...(inMix ?? {}) };
  const pinned = Object.values(pin).reduce((a, b) => a + b, 0);
  // Pins that fill the mix leave no room for anything else.
  if (!pinned || pinned >= 100) return { weights: toWeights(toShares(pinned ? pin : weights)), unknown };
  const rest = toShares(Object.fromEntries(Object.entries(weights).filter(([id]) => !(id in pin))));
  return {
    weights: toWeights({
      ...Object.fromEntries(Object.entries(rest).map(([id, x]) => [id, x * (1 - pinned / 100)])),
      ...Object.fromEntries(Object.entries(pin).map(([id, x]) => [id, x / 100])),
    }),
    unknown,
  };
}

/** Some models send 0 for every optional number; only a positive value counts. */
const positive = (x: unknown) => (typeof x === "number" && x > 0 ? x : undefined);
type MoveArg = { model: string; below?: string; above?: string; rank?: number; min_rank?: number; max_rank?: number };
const ids = (snapshot: Snapshot, list: unknown, fn: (snapshot: Snapshot, name: string) => string | null) =>
  ((Array.isArray(list) ? list : []) as string[]).map((x) => fn(snapshot, String(x))).filter((x): x is string => !!x);

const SEARCH_LIMIT = 15;

export const TOOL_SPECS = [
  {
    name: "get_mix",
    description: "Current mix (benchmark shares), mix metrics, and the top of the ranking.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "explain_model",
    description:
      "Why a model ranks where it does: each benchmark's share, the model's normalized score on it, its rank on that benchmark, and how much each benchmark pulls it ahead of (+) or behind (−) its neighbors above and below, in index points.",
    parameters: {
      type: "object",
      properties: { model: { type: "string" } },
      required: ["model"],
      additionalProperties: false,
    },
  },
  {
    name: "compare_models",
    description:
      "Why one model ranks above or below another under the current mix: each benchmark's share, both models' normalized scores on it, and how many index points it gives to which model. The points add up to the score gap.",
    parameters: {
      type: "object",
      properties: { a: { type: "string" }, b: { type: "string" } },
      required: ["a", "b"],
      additionalProperties: false,
    },
  },
  {
    name: "find_benchmarks",
    description:
      "Benchmarks (in or out of the mix) where a model is unusually strong or weak versus a comparison set (default: the other top-10 models). Use to find benchmarks to add or reweight to move a model.",
    parameters: {
      type: "object",
      properties: {
        model: { type: "string" },
        direction: { type: "string", enum: ["strong", "weak"] },
        against: { type: "array", items: { type: "string" } },
      },
      required: ["model", "direction"],
      additionalProperties: false,
    },
  },
  {
    name: "search_benchmarks",
    description:
      "Find benchmarks. query: by what they measure, words from the task, a name, or a category; any word can match and you get the 15 best matches with descriptions, so it is not a full list. name: every benchmark whose name contains this text. category (coding, agentic, professional, science, math, reasoning, games, knowledge, vision, long-context, creative, behavior, safety, multilingual, preference, composite, cost, speed, reliability, other): every benchmark in it. name and category return the complete list, and together they narrow each other. Use them whenever the user wants every or all of something.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string" },
        name: { type: "string", description: "text the benchmark's name must contain; returns every match" },
        category: { type: "string", description: "returns every benchmark in this category" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "solve_edit",
    description:
      "Optimizer for edits. Finds the smallest change to the current mix that satisfies ranking moves and benchmark constraints, while keeping other rankings stable and the mix clean (few benchmarks, roughly even shares, soft 5–40% band). Returns up to 3 verified candidates: balanced, smallest change, cleanest. Moves: below/above another model, exact rank, or min_rank (at least this low) / max_rank (at least this high).",
    parameters: {
      type: "object",
      properties: {
        moves: {
          type: "array",
          items: {
            type: "object",
            properties: {
              model: { type: "string" },
              below: { type: "string" },
              above: { type: "string" },
              rank: { type: "integer" },
              min_rank: { type: "integer" },
              max_rank: { type: "integer" },
            },
            required: ["model"],
            additionalProperties: false,
          },
        },
        exclude: { type: "array", items: { type: "string" }, description: "benchmarks that must be removed" },
        include: { type: "array", items: { type: "string" }, description: "benchmarks that must be in the mix" },
        keep_top: { type: "integer", description: "keep the order of the current top N (moved models aside)" },
        max_benchmarks: { type: "integer" },
        allow_add: {
          type: "boolean",
          description:
            "may add new benchmarks (default: true when moving models, false for a drop or include on its own)",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "fit_ranking",
    description:
      "Quality-aware generator (the onboarding algorithm). Builds a fresh mix that reproduces a model order, preferring fewer, higher-quality, focus-relevant benchmarks. Use for big changes or 'rebuild without X but keep my ranking'. Default order: the current top 16. Slower (~10 s).",
    parameters: {
      type: "object",
      properties: {
        order: { type: "array", items: { type: "string" } },
        exclude: { type: "array", items: { type: "string" } },
        focus: { type: "string", enum: FOCUS_IDS },
      },
      additionalProperties: false,
    },
  },
  {
    name: "try_mix",
    description:
      "Evaluate any mix you write by hand (benchmark → percent share). Returns metrics, how much weight moved from the original, churn, and the ranking with each model's previous rank. Use for simple manual tweaks or to check an idea.",
    parameters: {
      type: "object",
      properties: {
        pin: {
          type: "object",
          additionalProperties: { type: "number" },
          description:
            "benchmarks whose share must be exactly this percent; the other weights are scaled to fill the rest",
        },
        weights: { type: "object", additionalProperties: { type: "number" } },
      },
      required: ["weights"],
      additionalProperties: false,
    },
  },
  {
    name: "query_data",
    description:
      "Read values from the data as a table. Metrics: index (score under the user's current mix), cost (cost per task, USD), time (Artificial Analysis time per task, s: computed from output tokens and output speed, not timed, no tool time), speed (output tok/s over the whole request, first-token wait included), latency (time to first token, s), tokens (output tokens per task), or any benchmark by name or id (its published raw value). Pick models by name, or the top N of the user's ranking (default 10). efforts: best (each model's top-scoring effort, the default; one row per model), all (every measured effort; use this for any question about reasoning effort), or a list like [\"xhigh\",\"max\"]. Rows carry the model's lab and its rank in the user's ranking.",
    parameters: {
      type: "object",
      properties: {
        metrics: { type: "array", items: { type: "string" } },
        models: { type: "array", items: { type: "string" } },
        labs: {
          type: "array",
          items: { type: "string" },
          description: "only these labs' ranked models (OpenAI, Anthropic, Google…; Claude, GPT, Gemini work too)",
        },
        weights: {
          type: "string",
          enum: ["open", "closed", ""],
          description:
            "Leave empty unless the user asked for open-weights or closed-weights models. open or closed keeps only those (downloadable or not); combine with labs or top. Rows say each model's weights.",
        },
        top: { type: "integer" },
        efforts: {
          anyOf: [
            { type: "string", enum: ["best", "all"] },
            { type: "array", items: { type: "string" } },
          ],
        },
      },
      required: ["metrics"],
      additionalProperties: false,
    },
  },
  {
    name: "make_chart",
    description:
      'Build a chart from the data to embed in your answer. The values are filled from the data, not by you. Returns a chart number N and the numbers it shows; put [[chart:N]] on its own line in your reply where the chart belongs. Types: bar (one value per model; with efforts all or a list, one bar per model and effort), effort_lines (a metric across reasoning efforts, one line per model), effort_compare (grouped bars for the listed efforts, default xhigh and max), effort_delta (to_effort minus from_effort per model, absolute or percent; default max minus xhigh), scatter (metric on y against x_metric). Metrics as in query_data. Default models: the top of the user\'s ranking. For an exact mix of efforts across models (GPT-5.6 Sol at max next to Opus 5.5 at low), use bar or scatter with variants: each entry is a model plus effort ("GPT-5.6 Sol max"), and only those exact configurations are drawn (never both efforts of each model).',
    parameters: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["bar", "effort_lines", "effort_compare", "effort_delta", "scatter"] },
        metric: { type: "string" },
        x_metric: { type: "string" },
        models: { type: "array", items: { type: "string" } },
        variants: {
          type: "array",
          items: { type: "string" },
          description:
            'exact model + effort configurations, e.g. ["GPT-5.6 Sol max", "Opus 5.5 low"]; bar and scatter only; overrides models, labs and efforts',
        },
        labs: {
          type: "array",
          items: { type: "string" },
          description: "only these labs' ranked models (OpenAI, Anthropic, Google…; Claude, GPT, Gemini work too)",
        },
        weights: {
          type: "string",
          enum: ["open", "closed", ""],
          description:
            "Leave empty unless the user asked for open-weights or closed-weights models. open or closed keeps only those (downloadable or not); combine with labs or top. Rows say each model's weights.",
        },
        top: { type: "integer" },
        efforts: {
          anyOf: [
            { type: "string", enum: ["best", "all"] },
            { type: "array", items: { type: "string" } },
          ],
        },
        from_effort: { type: "string" },
        to_effort: { type: "string" },
        delta: { type: "string", enum: ["absolute", "percent"] },
        title: { type: "string", description: "short, plain; defaults to the metric name" },
      },
      required: ["type", "metric"],
      additionalProperties: false,
    },
  },
  {
    name: "set_models",
    description:
      "Choose which models the charts and ranking show (the Models list in chart settings), without changing the mix. mode: only (show just these, hide the rest), hide (hide these), show (show these again), reset (show every model). Name the models in models, or pass labs, weights (open or closed) or top (the first N in the user's ranking). Names may be rough or misspelled; the result lists what each matched and what was not found. Use highlight instead when the user only wants models to stand out.",
    parameters: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["only", "hide", "show", "reset"] },
        models: { type: "array", items: { type: "string" } },
        labs: { type: "array", items: { type: "string" } },
        weights: {
          type: "string",
          enum: ["open", "closed", ""],
          description: "Leave empty unless the user asked for open-weights or closed-weights models.",
        },
        top: { type: "number" },
      },
      required: ["mode"],
      additionalProperties: false,
    },
  },
  {
    name: "highlight",
    description:
      "Highlight models on every chart in the user's current view (or clear highlights). A name may carry an effort (\"Opus 5.5 max\") to feature exactly that effort; otherwise the model's best effort is featured. mode: set (replace, the default), add, remove, clear.",
    parameters: {
      type: "object",
      properties: {
        models: { type: "array", items: { type: "string" } },
        mode: { type: "string", enum: ["set", "add", "remove", "clear"] },
      },
      additionalProperties: false,
    },
  },
  {
    name: "set_theme",
    description: `Change how the site looks for this user: a theme (${THEME_CHOICES.map((t) => t.name).join(", ")}) and/or light/dark mode (system, light, dark). Some themes come in one mode only.`,
    parameters: {
      type: "object",
      properties: { theme: { type: "string" }, mode: { type: "string", enum: ["system", "light", "dark"] } },
      additionalProperties: false,
    },
  },
  {
    name: "propose",
    description:
      "Final step for any change: apply this mix for the user now. It ends your turn, so make any highlight or set_theme calls before it. Include a short plain-language summary of what changed and why, and, when the request was vague, one clarifying question plus 2–3 short reply suggestions.",
    parameters: {
      type: "object",
      properties: {
        pin: {
          type: "object",
          additionalProperties: { type: "number" },
          description:
            "benchmarks whose share must be exactly this percent; the other weights are scaled to fill the rest",
        },
        weights: { type: "object", additionalProperties: { type: "number" } },
        summary: { type: "string" },
        question: { type: "string" },
        suggestions: { type: "array", items: { type: "string" }, maxItems: 3 },
        partial: {
          type: "boolean",
          description:
            "true to apply the closest mix after solve_edit could not meet the request; the summary must say the goal is not met",
        },
        fresh: {
          type: "boolean",
          description:
            "true when this is a new mix built from a description of the user's work, so the ranking is expected to change; false (default) for edits to the current ranking",
        },
      },
      required: ["weights", "summary"],
      additionalProperties: false,
    },
  },
] as const;

/** Human-readable progress line for each tool call. */
export function stepLabel(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case "get_mix":
      return "Reading your mix";
    case "explain_model":
      return `Looking at why ${args.model} ranks where it does`;
    case "compare_models":
      return `Comparing ${args.a} and ${args.b}`;
    case "find_benchmarks":
      return `Finding benchmarks where ${args.model} is ${args.direction}`;
    case "search_benchmarks":
      return args.name
        ? `Listing benchmarks named “${args.name}”`
        : args.category
          ? `Listing ${args.category} benchmarks`
          : `Searching benchmarks for “${args.query}”`;
    case "solve_edit":
      return "Solving for the smallest change";
    case "fit_ranking":
      return "Rebuilding the mix with the quality-aware fitter";
    case "try_mix":
      return "Testing a mix";
    case "query_data":
      return "Reading the data";
    case "make_chart":
      return "Drawing a chart";
    case "set_models":
      return args.mode === "reset" ? "Showing every model" : "Choosing which models to show";
    case "highlight":
      return args.mode === "clear" ? "Clearing highlights" : "Highlighting models";
    case "set_theme":
      return "Changing the theme";
    case "propose":
      return "Applying the change";
    default:
      return name;
  }
}

export async function runTool(ctx: ToolContext, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { snapshot, original } = ctx;
  /** "Opus" means the user's best-ranked Opus, in every tool. */
  const modelId = (s: Snapshot, asked: string) => resolveModel(s, asked, dataOf(ctx).bestRank);
  switch (name) {
    case "get_mix":
      return describe(ctx, original.weights);
    case "explain_model": {
      const id = modelId(snapshot, String(args.model ?? ""));
      if (!id) return { error: `Unknown model: ${args.model}` };
      return (
        explainModel(snapshot, original, id) ?? {
          error: `${args.model} isn't ranked in this index (filtered out or too little measured data).`,
        }
      );
    }
    case "compare_models": {
      const a = modelId(snapshot, String(args.a ?? "")),
        b = modelId(snapshot, String(args.b ?? ""));
      if (!a || !b) return { error: `Unknown model: ${!a ? args.a : args.b}` };
      return (
        compareModels(snapshot, original, a, b) ?? {
          error: "One of those models isn't ranked under this index (filtered out or too little measured data).",
        }
      );
    }
    case "find_benchmarks": {
      const id = modelId(snapshot, String(args.model ?? ""));
      if (!id) return { error: `Unknown model: ${args.model}` };
      return benchmarksFor(
        snapshot,
        original,
        id,
        args.direction === "weak" ? "weak" : "strong",
        ids(snapshot, args.against, modelId),
      );
    }
    case "search_benchmarks": {
      const q = qualityOf(snapshot),
        models = new Map<string, Set<string>>();
      for (const o of snapshot.observations)
        (models.get(o.benchmarkId) ?? models.set(o.benchmarkId, new Set()).get(o.benchmarkId)!).add(
          o.variantId.split("@")[0],
        );
      const usable = snapshot.benchmarks.filter((b) => models.has(b.id)),
        title = (b: Snapshot["benchmarks"][number]) => norm(`${b.name} ${b.shortName ?? ""} ${b.id}`);
      // Asked for a set by name or category: the whole set, because a capped list reads as "that's all of them".
      const named = norm(String(args.name ?? "")),
        category = norm(String(args.category ?? "")).replace(/ /g, "-");
      if (named || category) {
        if (category && !usable.some((b) => categoriesOf(b).some((c) => c === category)))
          return {
            error: `Unknown category ${args.category}. Categories: ${[...new Set(usable.flatMap((b) => categoriesOf(b)))].join(", ")}.`,
          };
        const found = usable
          .filter(
            (b) => (!named || title(b).includes(named)) && (!category || categoriesOf(b).some((c) => c === category)),
          )
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        return {
          complete: true,
          total: found.length,
          benchmarks: found.map((b) => ({
            id: b.id,
            name: b.name,
            category: b.category,
            models: models.get(b.id)!.size,
            inMix: !!original.weights[b.id],
          })),
        };
      }
      // Any word of the query can match, best matches first, with the full description: the agent chooses benchmarks by what they measure.
      const terms = norm(String(args.query ?? ""))
        .split(" ")
        .filter((t) => t.length > 1);
      if (!terms.length) return { error: "Give a query, a name or a category." };
      const score = (b: Snapshot["benchmarks"][number]) => {
        const body = norm(b.description),
          head = title(b);
        return terms.reduce(
          (n, t) =>
            n +
            (head.includes(t) ? 3 : 0) +
            (categoriesOf(b).some((c) => c === t) ? 2 : 0) +
            (body.includes(t) ? 1 : 0),
          0,
        );
      };
      // Cost, speed and reliability are read from their own charts, not weighed into a capability mix.
      const found = usable
        .filter((b) => !["cost", "speed", "reliability"].includes(b.category))
        .map((b) => ({ b, s: score(b) }))
        .filter((x) => x.s > 0)
        .sort((a, c) => c.s - a.s);
      return {
        total: found.length,
        shown: Math.min(found.length, SEARCH_LIMIT),
        ...(found.length > SEARCH_LIMIT
          ? { note: `Only the best ${SEARCH_LIMIT} of ${found.length}. Use name or category for a complete list.` }
          : {}),
        benchmarks: found
          .slice(0, SEARCH_LIMIT)
          .map(({ b }) => ({
            id: b.id,
            name: b.name,
            category: b.category,
            categories: categoriesOf(b),
            quality: Math.round(q.get(b.id) ?? 50),
            models: models.get(b.id)!.size,
            inMix: !!original.weights[b.id],
            measures: b.description.slice(0, 320),
          })),
      };
    }
    case "solve_edit": {
      const moves: Move[] = [];
      for (const m of (Array.isArray(args.moves) ? args.moves : []) as MoveArg[]) {
        const model = modelId(snapshot, m.model);
        if (!model) return { error: `Unknown model: ${m.model}` };
        const below = m.below ? modelId(snapshot, m.below) : undefined,
          above = m.above ? modelId(snapshot, m.above) : undefined;
        if ((m.below && !below) || (m.above && !above))
          return { error: `Unknown model: ${m.below && !below ? m.below : m.above}` };
        moves.push({
          model,
          below: below ?? undefined,
          above: above ?? undefined,
          rank: positive(m.rank),
          minRank: positive(m.min_rank),
          maxRank: positive(m.max_rank),
        });
      }
      const goal: Goal = {
        moves,
        exclude: ids(snapshot, args.exclude, resolveBenchmark),
        include: ids(snapshot, args.include, resolveBenchmark),
        keepTop: positive(args.keep_top),
        maxBenchmarks: positive(args.max_benchmarks), // Dropping or keeping benchmarks never brings in new ones unless asked; only a ranking move may need one.
        allowAdd: typeof args.allow_add === "boolean" ? args.allow_add : moves.length > 0,
      };
      const r = solveEdit(
        snapshot,
        { ...mixEfforts(original, { ...original, weights: {} }), weights: original.weights },
        goal,
        { budgetMs: 9000 },
      );
      ctx.vetted = [...(ctx.vetted ?? []), ...r.candidates.filter((c) => c.satisfied).map((c) => toShares(c.weights))];
      ctx.unmet = !r.candidates.some((c) => c.satisfied);
      return {
        note: r.note || undefined,
        candidates: r.candidates.map((c) => ({
          label: c.label,
          satisfied: c.satisfied,
          weights: Object.fromEntries(Object.entries(c.weights).map(([id, w]) => [benchName(snapshot, id), w])),
          ...describe(ctx, c.weights, 15),
        })),
      };
    }
    case "fit_ranking": {
      const exclude = new Set(ids(snapshot, args.exclude, resolveBenchmark));
      const current = exactRanking(snapshot, original).rows.map((r) => r.modelId);
      const order =
        Array.isArray(args.order) && args.order.length >= 3
          ? (args.order as string[]).map((x) => modelId(snapshot, x)).filter((x): x is string => !!x)
          : current.slice(0, 16);
      const pruned: Snapshot = exclude.size
        ? {
            ...snapshot,
            benchmarks: snapshot.benchmarks.filter((b) => !exclude.has(b.id)),
            observations: snapshot.observations.filter((o) => !exclude.has(o.benchmarkId)),
          }
        : snapshot;
      const quality = Object.fromEntries(benchmarkQuality(pruned).map((x) => [x.id, x.score]));
      const focus = FOCUS_IDS.includes(args.focus as FocusId)
        ? (args.focus as FocusId)
        : (original.focus ?? "capabilities");
      const r = await fitPriors(
        pruned,
        order,
        () => {},
        quality,
        0,
        {},
        { focus, budgetMs: { soft: 6000, hard: 12000 }, rest: () => giveWay(75) },
      );
      return {
        exactOrder: r.exactMatch,
        fitScore: Math.round(r.fitScore),
        weights: Object.fromEntries(
          Object.entries(toWeights(toShares(r.weights))).map(([id, w]) => [benchName(snapshot, id), w]),
        ),
        ...describe(ctx, toWeights(toShares(r.weights)), 15),
      };
    }
    case "try_mix": {
      const { weights, unknown } = cleanWeights(
        snapshot,
        args.weights as Record<string, unknown>,
        args.pin as Record<string, unknown>,
        original.weights,
      );
      if (!Object.keys(weights).length) return { error: "No known benchmarks in that mix.", unknown };
      return { unknown: unknown.length ? unknown : undefined, ...describe(ctx, weights) };
    }
    case "query_data":
      return queryData(dataOf(ctx), args as DataArgs);
    case "make_chart": {
      if (ctx.charts.length >= 4) return { error: "Four charts is the limit for one answer." };
      const r = makeChart(dataOf(ctx), args as DataArgs);
      if (!r.chart) return r;
      r.chart.title = r.chart.title.replace(/\s*[—–]\s*/g, ": ");
      // The same data under another title is the same chart: point at the one already drawn.
      const strip = (c: AnswerChart) => JSON.stringify({ ...c, title: "", spec: undefined }),
        key = strip(r.chart),
        same = (c: AnswerChart) => strip(c) === key;
      const dup = ctx.charts.findIndex(same);
      if (dup >= 0)
        return {
          chart: dup + 1,
          title: ctx.charts[dup].title,
          duplicate: true,
          use: `Chart ${dup + 1} already shows exactly this; place [[chart:${dup + 1}]] once and don't draw it again.`,
        };
      r.chart.spec = specOf(args as DataArgs);
      ctx.charts.push(r.chart);
      return {
        chart: ctx.charts.length,
        title: r.chart.title,
        shown: r.shown,
        missing: r.missing?.length ? r.missing : undefined,
        use: `Put [[chart:${ctx.charts.length}]] on its own line in your reply.`,
      };
    }
    case "set_models": {
      const mode = String(args.mode ?? "only");
      // The whole field of models, ignoring what is hidden now, so "show X again" can find X.
      const base = { ...original, excludeModels: undefined, onlyModels: undefined };
      const full = computeIndex(snapshot, { ...base, variants: "all" });
      const universe = [...new Set([...full.ranked.map((r) => r.model.id), ...full.candidateModelIds])];
      const names = new Map(snapshot.models.map((m) => [m.id, m.name]));
      if (mode === "reset") {
        ctx.visibility = {};
        return { shown: universe.length, hidden: 0 };
      }
      const asked = (Array.isArray(args.models) ? args.models : []).map(String).filter(Boolean);
      const models = asked.filter((m) => !labModels({ ...ctx, data: undefined, original: base } as ToolContext, m)),
        labs = [
          ...(Array.isArray(args.labs) ? args.labs : []).map(String).filter(Boolean),
          ...asked.filter((m) => !models.includes(m)),
        ];
      const weights = args.weights === "open" || args.weights === "closed" ? args.weights : undefined,
        top = positive(args.top);
      if (!models.length && !labs.length && !weights && !top)
        return {
          error: "Say which models: names, a lab, open or closed weights, or a number from the top of the ranking.",
        };
      const view = new DataView(snapshot, base);
      // Names, and a lab / open-or-closed / top-N group, together: everything either one picks, from the whole field (ranked models first).
      const byName = models.length ? view.pick(models, undefined, "best") : undefined;
      const labIds = new Set(labs.map((l) => resolveLab(snapshot, l)).filter((x): x is string => !!x));
      const flag = new Map(snapshot.models.map((m) => [m.id, m.openWeights])),
        labOf = new Map(snapshot.models.map((m) => [m.id, m.labId]));
      let group = universe;
      if (labs.length) group = group.filter((id) => labIds.has(labOf.get(id) ?? ""));
      if (weights) group = group.filter((id) => flag.get(id) === (weights === "open"));
      if (top) group = group.slice(0, top);
      const p = {
        unknown: [...(byName?.unknown ?? []), ...labs.filter((l) => !resolveLab(snapshot, l))],
        unranked: byName?.unranked ?? [],
      };
      const targets = [
        ...new Set([...(byName?.rows.map((r) => r.model.id) ?? []), ...(labs.length || weights || top ? group : [])]),
      ].filter((id) => universe.includes(id));
      const matched = models
        .map((asked) => {
          const id = resolveModel(snapshot, asked, view.bestRank);
          const as = id ? names.get(id) : undefined;
          return as && norm(asked) !== norm(as) ? { asked, as } : null;
        })
        .filter(Boolean);
      const notes = {
        notFound: p.unknown.length ? p.unknown : undefined,
        notRanked: [
          ...new Set([
            ...p.unranked,
            ...models.filter((m) => {
              const id = resolveModel(snapshot, m, view.bestRank);
              return id && !universe.includes(id);
            }),
          ]),
        ].filter(Boolean),
        matched: matched.length ? matched : undefined,
      };
      if (!targets.length)
        return { error: "None of those models are ranked under this index, so nothing changed.", ...notes };
      const hidden = hiddenIds(
          original,
          universe,
          computeIndex(snapshot, { ...original, variants: "all" }, PAGE_VIEW).autoHidden,
        ),
        want = new Set(targets);
      const next =
        mode === "only"
          ? new Set(universe.filter((id) => !want.has(id)))
          : mode === "hide"
            ? new Set([...hidden, ...targets])
            : new Set([...hidden].filter((id) => !want.has(id)));
      if (next.size >= universe.length)
        return { error: "That would hide every model. Nothing changed; ask which ones to keep.", ...notes };
      ctx.visibility = { excludeModels: compactVisibility(next, universe).excludeModels };
      const shown = universe.filter((id) => !next.has(id));
      return {
        shown: shown.length,
        hidden: next.size,
        showing: shown.slice(0, 40).map((id) => names.get(id) ?? id),
        ...notes,
      };
    }
    case "highlight": {
      const mode = (args.mode as string) ?? "set",
        current = ctx.highlight ?? original.highlight ?? [];
      if (mode === "clear") {
        ctx.highlight = [];
        return { highlighted: [] };
      }
      const items: string[] = [],
        unknown: string[] = [],
        noEffort: string[] = [];
      // A lab's name ("Claude", "OpenAI") means that lab's ranked models, not the oldest model that happens to match the word.
      const named = ((Array.isArray(args.models) ? args.models : []) as string[]).flatMap((name) => {
        const lab = labModels(ctx, String(name));
        return lab ?? [String(name)];
      });
      for (const name of named) {
        const v = resolveVariant(snapshot, String(name), dataOf(ctx).bestRank);
        if (!v) {
          unknown.push(name);
          continue;
        }
        if (v.missingEffort) noEffort.push(`${name} (no ${v.missingEffort} measured)`);
        items.push(v.variantId ?? v.modelId);
      }
      if (!items.length)
        return {
          error: `No known models to highlight${unknown.length ? `: ${unknown.join(", ")} not in the data` : ""}.`,
        };
      const model = (it: string) => it.split("@")[0];
      ctx.highlight =
        mode === "remove"
          ? current.filter((it) => !items.some((x) => model(x) === model(it)))
          : mode === "add"
            ? [...current, ...items.filter((x) => !current.includes(x))]
            : items;
      const names = new Map(snapshot.models.map((m) => [m.id, m.name]));
      return {
        highlighted: ctx.highlight.map((it) => {
          const [m, e] = it.split("@");
          return e ? `${names.get(m) ?? m} ${e}` : (names.get(m) ?? m);
        }),
        unknown: unknown.length ? unknown : undefined,
        notMeasured: noEffort.length ? noEffort : undefined,
        notRanked: items.filter((it) => !dataOf(ctx).bestRank.has(model(it))).map((it) => names.get(model(it)) ?? it),
      };
    }
    case "set_theme": {
      const out: { id?: string; mode?: ThemeMode } = {};
      if (args.theme) {
        const n = norm(String(args.theme))
          .replace(/\b(theme|dark|light|mode)\b/g, "")
          .trim();
        const t =
          THEME_CHOICES.find((x) => norm(x.name) === n || x.id === n) ??
          THEME_CHOICES.find((x) => n && (norm(x.name).includes(n) || n.includes(norm(x.name).split(" ")[0])));
        if (!t)
          return { error: `Unknown theme ${args.theme}. Themes: ${THEME_CHOICES.map((x) => x.name).join(", ")}.` };
        out.id = t.id;
      }
      if (args.mode === "system" || args.mode === "light" || args.mode === "dark") out.mode = args.mode;
      if (!out.id && !out.mode) return { error: "Give a theme, a mode, or both." };
      const t = themeById(out.id ?? ctx.view?.theme ?? "bone"),
        pair = themeById(t?.pair);
      const single = t && !pair ? (t.dark ? "dark" : "light") : undefined;
      ctx.theme = out;
      return {
        applied: { theme: t?.name, mode: out.mode },
        note:
          [
            single && out.mode && out.mode !== "system" && out.mode !== single
              ? `${t!.name} only comes in ${single}, so the mode change has no visible effect until another theme is picked.`
              : "",
            ctx.view?.page === "page"
              ? "This is a published page: its owner's theme stays; the user's theme applies to the builder, Explore and model pages."
              : "",
          ]
            .filter(Boolean)
            .join(" ") || undefined,
      };
    }
    case "propose": {
      const { weights, unknown } = cleanWeights(
        snapshot,
        args.weights as Record<string, unknown>,
        args.pin as Record<string, unknown>,
        original.weights,
      );
      if (!Object.keys(weights).length) return { error: "No known benchmarks in that mix.", unknown };
      // Otherwise the reply would describe a change that never happened.
      if (distance(toShares(weights), toShares(original.weights)) < 0.005)
        return {
          error:
            "Not applied: this mix is the same as the current one, so nothing would change. A weight of 0 leaves a benchmark out: give each benchmark you mean to add a weight above 0.",
          unknown,
        };
      if (
        computeIndex(
          snapshot,
          mixEfforts(original, { ...original, weights, required: original.required.filter((id) => weights[id]) }),
        ).ranked.length < 3
      )
        return { error: "That mix ranks fewer than three models. Pick benchmarks with wider coverage." };
      // After a search that found nothing meeting the request, only a mix the solver vetted, or an explicit `partial`, goes through.
      if (ctx.unmet && args.partial !== true && !ctx.vetted?.some((v) => distance(v, toShares(weights)) < 0.02))
        return {
          error:
            "Not applied: the search found no mix that does what the user asked, and this one doesn't either. Tell the user plainly what can't be reached and what the closest mix achieves (ranks, not the goal). Only propose it with partial: true if you say in the summary that the goal is not met.",
        };
      // Guard against hand-made mixes that "move" a model by pulling previously unranked models above it.
      const vetted = args.fresh === true || ctx.vetted?.some((v) => distance(v, toShares(weights)) < 0.02);
      const entrants = vetted
        ? []
        : describe(ctx, weights, 10)
            .ranking.filter((r) => r.was == null || r.was > 20)
            .map((r) => r.model);
      if (entrants.length && !ctx.warned) {
        ctx.warned = true;
        return {
          error: `Not applied: this mix pulls models into the top 10 that weren't there before (${entrants.join(", ")}), which the user didn't ask for. Use solve_edit (it keeps new entrants out) or adjust, then propose again. If the user explicitly wants this, propose the same mix again.`,
        };
      }
      ctx.proposal = {
        weights,
        required: original.required.filter((id) => weights[id]),
        summary: String(args.summary ?? "").slice(0, 1200),
        question: args.question ? String(args.question).slice(0, 300) : undefined,
        suggestions: (Array.isArray(args.suggestions) ? args.suggestions : [])
          .map((s) => String(s).slice(0, 80))
          .filter((s) => !/^(undo|revert)\b/i.test(s.trim()))
          .slice(0, 3),
      };
      return { applied: true };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}
