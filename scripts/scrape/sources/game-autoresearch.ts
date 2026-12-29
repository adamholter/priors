/**
 * Game Autoresearch Bench (Kevin Zhang and Max Bittker, released 2026-11-25): can an AI agent train a strong game-playing bot on
 * its own with a small GPU budget? Each agent (Harbor's Terminus-2 harness) gets a game simulator, editable training code and a
 * budget on NVIDIA L40S GPUs; it chooses what to try and how long to train, then the authors retrain its final recipe from scratch
 * and grade it against private evaluation panels.
 *
 * The headline is the article's Figure 1, which the page computes in the browser
 * (external-website/src/posts/autoresearch/TopScore.tsx). We fetch the same inputs from the public repo and repeat that math.
 * Since 2026-12-21 (reports/compute-advantage-fig1-2026-12-21) Figure 1 is a training-compute advantage, not the earlier
 * six-task standardized score (50 = reference average), which is kept frozen as `game-autoresearch` v1:
 *   - five RL training tasks: Polytopia from an empty file (polytopia13.json Elo, inverted through the 82-network starter curve),
 *     Polytopia starter recipes (the starter's training compute to match each recipe at 1 h and 8 h, net of frozen budget-cell
 *     offsets), Pokémon 3v3, the Generals tournament and Hex 13×13 (Elo to compute as 2^((Elo − anchor) / Elo-per-doubling));
 *   - each task is a multiplier against the ten reference models' geometric mean (1.0× = their average; 2× = the same Elo for
 *     half the training compute), and a model's value is the geometric mean over the five; a model needs all five.
 * The frozen anchors, slopes, offsets and curve fits are read from the page's own source files, so a recalibration carries over;
 * if those files change shape the scrape fails instead of guessing. Forecasting is no longer part of the headline.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const GAME_AUTORESEARCH_ID = "game-autoresearch";
/** The measure's version: "1" was the six-task standardized score (frozen), "2" the training-compute advantage. */
export const GAME_AUTORESEARCH_VERSION = "2";
export const GAME_AUTORESEARCH_URL = "https://gameautoresearch.github.io/";
export const GAME_AUTORESEARCH_REPO = "https://github.com/gameautoresearch/gameautoresearch.github.io";
const RAW =
  "https://raw.githubusercontent.com/gameautoresearch/gameautoresearch.github.io/HEAD/external-website/src/posts/autoresearch/";
export const GAME_AUTORESEARCH_FILES = [
  "TopScore.tsx",
  "CostMultiplier.tsx",
  "top-scores.json",
  "budget.json",
  "polytopia13.json",
  "generals-tournament.json",
  "hex13.json",
] as const;
type Files = Record<(typeof GAME_AUTORESEARCH_FILES)[number], string>;

const TASKS = ["poly_empty", "recipe8", "poke", "generals_t", "hex"] as const;
type Task = (typeof TASKS)[number];
const TASK_NAMES: Record<Task, string> = {
  poly_empty: "Polytopia, empty file",
  recipe8: "Polytopia, starter recipes",
  poke: "Pokémon 3v3",
  generals_t: "Generals tournament",
  hex: "Hex 13×13",
};

const fail = (what: string): never => {
  throw new Error(`Game Autoresearch Bench: ${what}; the article's source changed?`);
};
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const num = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : fail(`unreadable number ${s}`);
};
const NUM = String.raw`(-?[\d.]+(?:e-?\d+)?)`;

/** The `{ ... }` body after `const NAME ... = {`, matched to its closing brace. */
function block(src: string, name: string): string {
  const at = new RegExp(`const ${name}\\b[^=]*=\\s*\\{`).exec(src) ?? fail(`no ${name}`);
  let depth = 1,
    i = at.index + at[0].length;
  for (; i < src.length && depth; i++) depth += src[i] === "{" ? 1 : src[i] === "}" ? -1 : 0;
  return src.slice(at.index + at[0].length, i - 1);
}
const stringArray = (src: string, name: string) =>
  [
    ...(new RegExp(`const ${name}\\s*=\\s*\\[([^\\]]*)\\]`).exec(src)?.[1] ?? fail(`no ${name}`)).matchAll(
      /"([^"]+)"/g,
    ),
  ].map((m) => m[1]);
const numbers = (body: string): Record<string, number> =>
  Object.fromEntries(
    [...body.matchAll(new RegExp(String.raw`^\s*(?:"([^"]+)"|([^\s":]+)):\s*${NUM}`, "gm"))].map((m) => [
      m[1] ?? m[2],
      num(m[3]),
    ]),
  );
const fitOf = (src: string, name: string) => {
  const f =
    new RegExp(String.raw`const ${name}\s*=\s*\{\s*einf:\s*${NUM},\s*b:\s*${NUM},\s*alpha:\s*${NUM}\s*\}`).exec(src) ??
    fail(`no ${name} curve fit`);
  return { einf: num(f[1]), b: num(f[2]), alpha: num(f[3]) };
};

type Fit = { einf: number; b: number; alpha: number };
export interface FrozenScale {
  references: string[];
  cells: Record<"1h" | "8h", Record<string, number>>;
  crash: number;
  slopes: Record<"poke" | "generals_t" | "hex", number>;
  anchors: {
    poly_empty_starter_gmean: number;
    recipe8_starter_gmean: number;
    poke_mean_elo: number;
    generals_mean_elo: number;
    hex_mean_elo: number;
  };
  /** polytopia13.json's pooled scale to the starter curve's: the shared starter-65m and starter-200m Elos on the frontier scale. */
  poly13Shared: { "starter-65m": number; "starter-200m": number };
  polyFit: Fit;
  starterFit: Fit;
}

export function readScale(topScore: string, costMultiplier: string): FrozenScale {
  if (stringArray(topScore, "TRAINING_TASKS").join() !== TASKS.join()) fail("the task list moved");
  const references = stringArray(topScore, "REFERENCE_MODELS");
  if (references.length < 5) fail("too few reference models");
  const offsets = block(topScore, "CELL_OFFSETS");
  const cells = Object.fromEntries(
    (["1h", "8h"] as const).map((k) => {
      const body = new RegExp(`"${k}":\\s*\\{([^}]*)\\}`).exec(offsets)?.[1] ?? fail(`no ${k} cell offsets`);
      return [k, numbers(body)];
    }),
  ) as FrozenScale["cells"];
  if (Object.keys(cells["1h"]).length < 3 || Object.keys(cells["8h"]).length < 3) fail("too few cell offsets");
  const crash = num(/const CRASH_MULT\s*=\s*([\d.]+)/.exec(topScore)?.[1] ?? fail("no CRASH_MULT"));
  const slopes = numbers(block(topScore, "ELO_PER_DOUBLING"));
  for (const k of ["poke", "generals_t", "hex"]) if (!(slopes[k] > 0)) fail(`no Elo-per-doubling slope for ${k}`);
  const anchors = numbers(block(topScore, "ANCHORS"));
  for (const k of [
    "poly_empty_starter_gmean",
    "recipe8_starter_gmean",
    "poke_mean_elo",
    "generals_mean_elo",
    "hex_mean_elo",
  ])
    if (anchors[k] === undefined) fail(`no anchor ${k}`);
  const shared =
    new RegExp(
      String.raw`POLY13\.refs\["starter-65m"\]\s*-\s*${NUM}\s*\+\s*\(POLY13\.refs\["starter-200m"\]\s*-\s*${NUM}\)\)\s*/\s*2`,
    ).exec(topScore) ?? fail("no POLY13_OFFSET");
  if (!/POLY13_PPO15_H\s*=\s*polyFitHours\(0 - POLY13_OFFSET\)/.test(topScore)) fail("no POLY13_PPO15_H");
  return {
    references,
    cells,
    crash,
    slopes: slopes as FrozenScale["slopes"],
    anchors: anchors as FrozenScale["anchors"],
    poly13Shared: { "starter-65m": num(shared[1]), "starter-200m": num(shared[2]) },
    polyFit: fitOf(topScore, "POLY_FIT"),
    starterFit: fitOf(costMultiplier, "FIT"),
  };
}

interface Recipe {
  model: string;
  cell: string;
  broken: boolean;
  multiplier1h: number | null;
  curve: { hours: number; elo: number }[];
}
interface Budget {
  starter: { hours: number; elo: number; n: number }[];
  recipes: Recipe[];
  fill?: Recipe[];
}
const fitHours = (fit: Fit) => (elo: number) => (fit.b / Math.max(fit.einf - elo, 1e-9)) ** (1 / fit.alpha);

/** Starter training hours to reach an Elo: the monotone (PAVA) starter curve, extended past its longest run by the fitted power law. */
function starterHours(budget: Budget, fit: Fit): (elo: number) => number {
  const blocks: { lt: number; elo: number; w: number }[] = [];
  for (const p of budget.starter) {
    blocks.push({ lt: Math.log2(p.hours), elo: p.elo, w: p.n });
    while (blocks.length > 1 && blocks[blocks.length - 2].elo >= blocks[blocks.length - 1].elo) {
      const b = blocks.pop()!,
        a = blocks.pop()!,
        w = a.w + b.w;
      blocks.push({ lt: (a.lt * a.w + b.lt * b.w) / w, elo: (a.elo * a.w + b.elo * b.w) / w, w });
    }
  }
  const k = blocks.map((b) => ({ hours: 2 ** b.lt, elo: b.elo }));
  if (k.length < 2) fail("starter curve has under two points");
  const top = k[k.length - 1],
    fh = fitHours(fit);
  return (elo) => {
    if (elo >= top.elo) return top.hours * (fh(elo) / fh(top.elo));
    if (elo <= k[0].elo)
      return k[0].hours * 2 ** ((elo - k[0].elo) / ((k[1].elo - k[0].elo) / Math.log2(k[1].hours / k[0].hours)));
    for (let i = 1; i < k.length; i++)
      if (elo <= k[i].elo)
        return k[i - 1].hours * (k[i].hours / k[i - 1].hours) ** ((elo - k[i - 1].elo) / (k[i].elo - k[i - 1].elo));
    return top.hours;
  };
}

/** Starter-recipe multiplier per model: exp(mean of its 1 h and 8 h log multipliers, each net of the frozen offset of the budget cell it ran). */
function recipeMultipliers(budget: Budget, scale: FrozenScale): Record<string, number> {
  const hoursFor = starterHours(budget, scale.starterFit);
  const obs: Record<"1h" | "8h", { model: string; cell: string; y: number }[]> = { "1h": [], "8h": [] };
  for (const r of [...budget.recipes, ...(budget.fill ?? [])]) {
    if (r.cell === "zero-shot") continue;
    const model = r.model === "Opus 5.5" ? "Claude Opus 5.5" : r.model,
      end = r.curve[r.curve.length - 1];
    obs["1h"].push({
      model,
      cell: r.cell,
      y: Math.log(r.broken || r.multiplier1h === null ? scale.crash : r.multiplier1h),
    });
    obs["8h"].push({
      model,
      cell: r.cell,
      y: Math.log(r.broken || !end ? scale.crash : hoursFor(end.elo) / end.hours),
    });
  }
  const effect = (k: "1h" | "8h", m: string) => {
    const mine = obs[k].filter((o) => o.model === m && scale.cells[k][o.cell] !== undefined);
    return mine.length ? mean(mine.map((o) => o.y - scale.cells[k][o.cell])) : undefined;
  };
  const out: Record<string, number> = {};
  for (const m of new Set(obs["8h"].map((o) => o.model))) {
    const e1 = effect("1h", m),
      e8 = effect("8h", m);
    if (e1 !== undefined && e8 !== undefined) out[m] = Math.exp((e1 + e8) / 2);
  }
  return out;
}

export interface OverallRow {
  model: string;
  multiplier: number;
  lo: number;
  hi: number;
  tasks: Record<Task, { raw: number; multiplier: number }>;
}

/** Each task's raw value and multiplier for every model, plus the anchors recomputed from the data (the page's own drift check). */
export function taskMultipliers(files: Files) {
  const scale = readScale(files["TopScore.tsx"], files["CostMultiplier.tsx"]);
  const poly13 = JSON.parse(files["polytopia13.json"]) as {
    models: { label: string; final: { elo: number } }[];
    refs: Record<string, number>;
  };
  const top = JSON.parse(files["top-scores.json"]) as { tasks: { id: string; scores: Record<string, number> }[] };
  const raw: Record<Task, Record<string, number>> = {
    poly_empty: Object.fromEntries(poly13.models.map((m) => [m.label, m.final.elo])),
    recipe8: recipeMultipliers(JSON.parse(files["budget.json"]) as Budget, scale),
    poke: top.tasks.find((t) => t.id === "poke")?.scores ?? fail("no Pokémon scores"),
    generals_t: Object.fromEntries(
      (JSON.parse(files["generals-tournament.json"]) as { rows: { model: string; elo: number }[] }).rows.map((r) => [
        r.model,
        r.elo,
      ]),
    ),
    hex: Object.fromEntries(
      (JSON.parse(files["hex13.json"]) as { models: { model: string; elo: number }[] }).models.map((r) => [
        r.model,
        r.elo,
      ]),
    ),
  };
  for (const t of TASKS) if (!Object.keys(raw[t]).length) fail(`no scores for ${t}`);
  const r65 = poly13.refs["starter-65m"],
    r200 = poly13.refs["starter-200m"];
  if (typeof r65 !== "number" || typeof r200 !== "number") fail("no starter references in polytopia13.json");
  const offset = (r65 - scale.poly13Shared["starter-65m"] + (r200 - scale.poly13Shared["starter-200m"])) / 2;
  const polyHours = fitHours(scale.polyFit),
    ppo15 = polyHours(0 - offset);
  const polyStarter = (elo: number) => polyHours(elo - offset) / ppo15;
  const scoreToElo = (score: number) => {
    const p = Math.min(Math.max(score / 100, 1e-6), 1 - 1e-6);
    return 400 * Math.log10(p / (1 - p));
  };
  const { anchors: a, slopes } = scale;
  const multiplier = (t: Task, v: number) =>
    t === "poly_empty"
      ? polyStarter(v) / a.poly_empty_starter_gmean
      : t === "recipe8"
        ? v / a.recipe8_starter_gmean
        : t === "poke"
          ? 2 ** ((scoreToElo(v) - a.poke_mean_elo) / slopes.poke)
          : t === "generals_t"
            ? 2 ** ((v - a.generals_mean_elo) / slopes.generals_t)
            : 2 ** ((v - a.hex_mean_elo) / slopes.hex);
  const refs = scale.references,
    gmean = (v: number[]) => Math.exp(mean(v.map(Math.log)));
  const recomputed = {
    poly_empty_starter_gmean: gmean(refs.map((m) => polyStarter(raw.poly_empty[m]))),
    recipe8_starter_gmean: gmean(refs.map((m) => raw.recipe8[m])),
    poke_mean_elo: mean(refs.map((m) => scoreToElo(raw.poke[m]))),
    generals_mean_elo: mean(refs.map((m) => raw.generals_t[m])),
    hex_mean_elo: mean(refs.map((m) => raw.hex[m])),
  };
  return { scale, raw, multiplier, recomputed };
}

export function overallScores(files: Files): OverallRow[] {
  const { scale, raw, multiplier } = taskMultipliers(files);
  const candidates = [...new Set([...Object.keys(raw.poly_empty), ...Object.keys(raw.hex), ...scale.references])];
  return candidates
    .filter((m) => TASKS.every((t) => raw[t][m] !== undefined))
    .map((m) => {
      const tasks = Object.fromEntries(
        TASKS.map((t) => [t, { raw: raw[t][m], multiplier: multiplier(t, raw[t][m]) }]),
      ) as OverallRow["tasks"];
      const logs = TASKS.map((t) => Math.log(tasks[t].multiplier)),
        mu = mean(logs);
      const se = Math.sqrt(logs.reduce((acc, x) => acc + (x - mu) ** 2, 0) / (logs.length - 1) / logs.length);
      return { model: m, multiplier: Math.exp(mu), lo: Math.exp(mu - se), hi: Math.exp(mu + se), tasks };
    })
    .sort((a, b) => b.multiplier - a.multiplier);
}

const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

export function parseGameAutoresearch(files: Files): { rows: RawRow[]; benchmark: Benchmark } {
  const overall = overallScores(files);
  const rows: RawRow[] = overall.map((r, i) => ({
    benchmarkId: GAME_AUTORESEARCH_ID,
    modelLabel: r.model,
    value: round(r.multiplier, 2),
    rank: i + 1,
    harness: "Terminus-2",
    sourceUrl: GAME_AUTORESEARCH_URL,
    ci: [round(r.lo, 2), round(r.hi, 2)],
    note: "Training-compute advantage, the geometric mean over five RL training tasks (1.0 = the ten reference models' average; 2 = the same Elo with half the training compute); the interval is ±1 geometric standard error across those tasks",
    details: {
      log2Multiplier: round(Math.log2(r.multiplier), 3),
      tasks: Object.fromEntries(
        TASKS.map((t) => [
          TASK_NAMES[t],
          { raw: round(r.tasks[t].raw, 3), multiplier: round(r.tasks[t].multiplier, 3) },
        ]),
      ),
    },
  }));
  const benchmark: Benchmark = {
    id: GAME_AUTORESEARCH_ID,
    version: GAME_AUTORESEARCH_VERSION,
    sourceId: "game-autoresearch",
    name: "Game Autoresearch Bench",
    shortName: "Game Autoresearch",
    url: GAME_AUTORESEARCH_URL,
    unit: "score",
    higherIsBetter: true,
    category: "science",
    categories: ["science", "agentic", "coding"],
    eligibleForDefault: false,
    defaultWeight: 0,
    description:
      "Can an agent train a strong game bot on its own with a small GPU budget? It gets a simulator, editable training code and L40S GPU time, picks its experiments, and its final recipe is retrained and graded on private panels. Value is the training-compute advantage over five RL tasks across Polytopia, Pokémon, Generals and Hex: 1.0 is the ten reference models' average, 2 reaches the same Elo with half the training compute (geometric mean across tasks).",
  };
  return { rows, benchmark };
}

const source: Source = {
  id: "game-autoresearch",
  name: "Game Autoresearch Bench",
  url: GAME_AUTORESEARCH_URL,
  async scrape(ctx): Promise<ScrapeResult> {
    const files = Object.fromEntries(
      await Promise.all(GAME_AUTORESEARCH_FILES.map(async (f) => [f, await ctx.fetchText(RAW + f)])),
    ) as Files;
    const { rows, benchmark } = parseGameAutoresearch(files);
    if (rows.length < 5) throw new Error(`Game Autoresearch Bench: ${rows.length} ranked models`);
    return {
      benchmarks: [benchmark],
      rows,
      raw: Object.fromEntries(Object.entries(files).map(([f, t]) => [f.endsWith(".tsx") ? `${f}.txt` : f, t])),
      notes: [`${rows.length} models ranked over five training tasks; #1 ${rows[0].modelLabel} ${rows[0].value}x`],
    };
  },
};
export default source;
