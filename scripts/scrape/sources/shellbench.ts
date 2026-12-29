/**
 * ShellBench (openclaw.ai/blog/shellbench, the OpenClaw Foundation with Parsewave, Hugging Face and others; arXiv 2611.32946):
 * 100 everyday requests in realistic file workspaces, run in five agent harnesses (Claude Code, Codex, Hermes, OpenClaw, Pi) at
 * three reasoning efforts, three attempts each. An attempt passes only when every check holds; GPT-6.1 Sol grades 90 tasks
 * against rubrics and 10 are tested by code. The December study (3 December 2026) has 19 models and 84,600 attempts.
 *
 * No results file is published (the Hugging Face dataset holds 20 of the tasks, no scores), so the numbers below are copied from
 * the study: pass rates by harness from the table figure in the December post; dollars per attempt and pass rates by effort from
 * Tables 6 and 8 of the paper, which covers 12 of the models with the same pass rates; and three December models' dollars from
 * the labels on the post's cost figure. The scrape checks that the post still states the same study and serves the same table
 * figure, and that neither post links a ShellBench post not read here. Any of those fails it, and the table is re-read by hand.
 */
import { createHash } from "node:crypto";
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const SHELLBENCH_ID = "shellbench";
const BLOG = "https://openclaw.ai/blog";
const POST = `${BLOG}/shellbench-december-update`;
const RELEASE = `${BLOG}/shellbench`;
const PAPER = "https://arxiv.org/abs/2611.32946";
export const TABLE_FIGURE = `${POST}/model-harness-pass-rates-v2.png`;
export const TABLE_SHA256 = "9eafbeea632c81e44e19d9cda7d2e724ca12ed72168beb96c5904fb272dd0ad7";
const UPDATED = "2026-12-03";

export const HARNESSES = [
  { id: "openclaw", name: "OpenClaw" },
  { id: "pi", name: "Pi" },
  { id: "hermes", name: "Hermes" },
  { id: "codex", name: "Codex" },
  { id: "claude-code", name: "Claude Code" },
] as const;

type PerHarness = [number | null, number | null, number | null, number | null, number | null];

/** Share of single attempts passed, by harness in the order of HARNESSES, then the post's average over the harnesses run. */
export const PASS: [model: string, byHarness: PerHarness, overall: number][] = [
  ["GPT-6 Astra", [62.4, 65.3, 64.7, 64.7, 55.4], 62.5],
  ["Claude Fable 5.2", [60.0, 61.0, 65.3, 60.0, 63.0], 61.9],
  ["GPT-6.1 Sol", [63.0, 62.6, 64.7, 63.6, 53.2], 61.4],
  ["GPT-6.2 Astra", [59.6, 60.6, 60.6, 56.8, 56.6], 58.8],
  ["Gemini 4 Carbon", [60.0, 54.6, 61.1, 63.7, 54.1], 58.7],
  ["GPT-6.2 Sol", [53.6, 58.0, 59.0, 51.7, 51.2], 54.7],
  ["Hy4", [47.4, 54.8, 46.0, 46.6, 51.6], 49.3],
  ["Muse Wonder Full", [48.7, 56.0, 44.6, 49.4, 38.1], 47.4],
  ["Claude Opus 5.5", [49.3, 45.4, 49.3, 45.1, 45.6], 47.0],
  ["Muse Wonder 1.0", [37.4, 41.1, 37.9, 39.7, 42.4], 39.7],
  ["DeepSeek V4.1 Flash", [39.6, 41.2, null, 34.1, 43.8], 39.7],
  ["Claude Sonnet 5.5", [37.4, 35.9, 36.9, 37.4, 41.9], 37.9],
  ["Qwen 3.8 Flash", [31.2, 42.8, 30.9, 43.9, 36.0], 37.0],
  ["Kimi K3.1 Pro", [36.6, 34.7, 36.2, 30.2, 39.2], 35.4],
  ["Inkling 2 Small", [31.0, 35.4, 30.7, 35.9, 35.8], 33.8],
  ["MiMo-V2.6-Pro", [33.3, 34.1, 27.3, 19.6, 35.4], 30.0],
  ["DeepSeek V4 Pro", [22.3, 21.2, 18.2, 20.3, 23.4], 21.1],
  ["GLM-5.3 Flash", [19.6, 22.0, 23.3, 10.4, 24.1], 19.9],
  ["GPT-6 Luna", [20.3, 19.7, 17.3, 21.3, 15.1], 18.8],
];

/** Estimated solver-token dollars per attempt at the study's list prices of 18 November 2026: by harness, then the average (paper, Table 8). */
export const COST: Record<string, [...PerHarness, average: number]> = {
  "GPT-6 Astra": [1.94, 0.6, 0.86, 0.83, 1.27, 1.1],
  "Claude Fable 5.2": [0.93, 0.71, 0.81, 0.89, 0.82, 0.83],
  "GPT-6.1 Sol": [0.33, 0.1, 0.15, 0.15, 0.21, 0.19],
  "Gemini 4 Carbon": [0.36, null, 0.39, 0.56, 0.53, 0.46],
  "Muse Wonder Full": [0.63, 0.44, 0.32, 0.33, 0.5, 0.44],
  "Claude Opus 5.5": [0.35, 0.27, 0.33, 0.29, 0.34, 0.32],
  "Muse Wonder 1.0": [0.54, 0.39, 0.33, 0.31, 0.51, 0.42],
  "DeepSeek V4.1 Flash": [0.028, 0.019, null, 0.022, 0.15, 0.054],
  "Claude Sonnet 5.5": [0.15, 0.1, 0.13, 0.12, 0.16, 0.13],
  "Kimi K3.1 Pro": [0.34, 0.17, 0.27, 0.19, 0.83, 0.36],
  "DeepSeek V4 Pro": [0.069, 0.061, 0.083, 0.072, 0.48, 0.15],
  "GPT-6 Luna": [0.019, 0.007, 0.012, 0.011, 0.02, 0.014],
};
/** December models whose average the post's cost figure labels; no per-harness dollars are published for them. */
const COST_LABELLED: Record<string, number> = { "GPT-6.2 Sol": 0.18, Hy4: 0.085, "Qwen 3.8 Flash": 0.024 };
const COST_NOTE: Record<string, string> = {
  "Gemini 4 Carbon": "cost averages four harnesses (no token counts in Pi)",
  "Muse Wonder Full": "cost estimated at Muse Wonder 1.0 prices",
};

/** Pass rate at the model's lowest, middle and highest effort, then the share of tasks passed on all three attempts (paper, Table 6). */
export const BY_EFFORT: Record<string, [lowest: number, middle: number, highest: number, allThree: number]> = {
  "GPT-6 Astra": [60.1, 63.2, 64.3, 48.8],
  "Claude Fable 5.2": [60.6, 61.5, 63.5, 47.0],
  "GPT-6.1 Sol": [59.4, 61.8, 63.0, 45.8],
  "Gemini 4 Carbon": [60.4, 59.4, 56.3, 44.8],
  "Muse Wonder Full": [47.4, 46.9, 47.8, 26.0],
  "Claude Opus 5.5": [38.3, 49.7, 52.9, 29.4],
  "Muse Wonder 1.0": [37.8, 38.6, 42.7, 21.3],
  "DeepSeek V4.1 Flash": [36.3, 39.4, 43.2, 19.4],
  "Claude Sonnet 5.5": [29.8, 35.1, 48.9, 18.5],
  "Kimi K3.1 Pro": [28.9, 34.1, 43.1, 19.4],
  "DeepSeek V4 Pro": [17.3, 18.9, 27.1, 7.5],
  "GPT-6 Luna": [15.3, 19.9, 21.0, 8.5],
};
/** These offer low, high and max as their three levels; the rest low, medium and high. */
const LOW_HIGH_MAX = new Set(["DeepSeek V4.1 Flash", "Kimi K3.1 Pro", "DeepSeek V4 Pro"]);
/** The paper's model identifiers name the DeepSeek checkpoints the tables do not (deepseek-v4.1-flash-1017, deepseek-v4-pro-0813). */
const LABEL: Record<string, string> = {
  "DeepSeek V4.1 Flash": "DeepSeek V4.1 Flash 1017",
  "DeepSeek V4 Pro": "DeepSeek V4 Pro 0813",
};

const levels = (model: string) => (LOW_HIGH_MAX.has(model) ? ["low", "high", "max"] : ["low", "medium", "high"]);

export function shellBenchResult(): ScrapeResult {
  const common = {
    sourceId: SHELLBENCH_ID,
    url: POST,
    lastUpdated: UPDATED,
    unit: "percent" as const,
    higherIsBetter: true,
    effortBasis: "averaged" as const,
    category: "agentic" as const,
    normalization: { kind: "linear" as const, min: 0, max: 100 },
    defaultWeight: 0,
  };
  const benchmarks: Benchmark[] = [
    {
      ...common,
      id: SHELLBENCH_ID,
      name: "ShellBench",
      shortName: "ShellBench",
      eligibleForDefault: true,
      description:
        "Agents get 100 short everyday requests in realistic file workspaces (mail, calendars, spreadsheets, receipts, saved pages) and work in Claude Code, Codex, Hermes, OpenClaw or Pi. An attempt passes only when every check holds, safety checks included; GPT-6.1 Sol grades 90 tasks against rubrics and 10 are tested by code. Value is the share of attempts passed, averaged over the harnesses and three reasoning efforts. From the OpenClaw Foundation and collaborators.",
      notice: "DeepSeek V4.1 Flash was not run in Hermes, so its score averages four harnesses.",
    },
    ...HARNESSES.map((h): Benchmark => ({
      ...common,
      id: `${SHELLBENCH_ID}-${h.id}`,
      name: `ShellBench: ${h.name}`,
      shortName: `ShellBench ${h.name}`,
      variantOf: SHELLBENCH_ID,
      variantLabel: h.name,
      eligibleForDefault: false,
      description: `ShellBench's 100 everyday requests with every model working in ${h.name}. Value is the share of attempts passed, averaged over three reasoning efforts.`,
      ...(h.id === "hermes" ? { notice: "DeepSeek V4.1 Flash was not run in Hermes." } : {}),
    })),
  ];

  const rows: RawRow[] = [];
  for (const [model, byHarness, overall] of PASS) {
    const modelLabel = LABEL[model] ?? model,
      cost = COST[model],
      effort = BY_EFFORT[model],
      ran = byHarness.filter((v) => v != null).length;
    const average = cost?.[5] ?? COST_LABELLED[model],
      names = levels(model);
    rows.push({
      benchmarkId: SHELLBENCH_ID,
      modelLabel,
      value: overall,
      sourceUrl: POST,
      ...(average != null ? { costUsd: average } : {}),
      note: [
        ran === 5 ? "average of five harnesses" : "average of four harnesses (not run in Hermes)",
        effort && `${names.map((n, i) => `${n} ${effort[i]}%`).join(", ")}`,
        effort && `passed all three attempts on ${effort[3]}%`,
        COST_NOTE[model],
      ]
        .filter(Boolean)
        .join(" · "),
      details: {
        byHarnessPct: Object.fromEntries(
          HARNESSES.flatMap((h, i) => (byHarness[i] == null ? [] : [[h.name, byHarness[i]]])),
        ),
        ...(effort
          ? {
              byEffortPct: Object.fromEntries(names.map((n, i) => [n, effort[i]])),
              passedAllThreePct: effort[3],
              paper: PAPER,
            }
          : {}),
      },
    });
    HARNESSES.forEach((h, i) => {
      const value = byHarness[i],
        spent = cost?.[i];
      if (value != null)
        rows.push({
          benchmarkId: `${SHELLBENCH_ID}-${h.id}`,
          modelLabel,
          value,
          harness: h.name,
          sourceUrl: POST,
          ...(spent != null ? { costUsd: spent } : {}),
          note: `in ${h.name}, three reasoning efforts averaged`,
        });
    });
  }
  return { benchmarks, rows, raw: {}, notes: [`${PASS.length} models, ${HARNESSES.length} harnesses, December study`] };
}

/** Fails when the study this source copied is no longer what the publisher serves. */
export function checkStudy(post: string, release: string, tableSha256: string): void {
  for (const said of ["adds seven models to reach 19", "84,600 attempts", "GPT-6 Astra leads at 62.5%", TABLE_FIGURE]) {
    if (!post.includes(said))
      throw new Error(`ShellBench's December post changed: it no longer says "${said}". Re-read the results.`);
  }
  const unread = [
    ...new Set([...`${post}\n${release}`.matchAll(/\/blog\/(shellbench[a-z0-9-]*)/g)].map((m) => m[1])),
  ].filter((slug) => slug !== "shellbench" && slug !== "shellbench-december-update");
  if (unread.length) throw new Error(`ShellBench has a new post: ${unread.join(", ")}. Read its results.`);
  if (tableSha256 !== TABLE_SHA256)
    throw new Error("ShellBench replaced its December results table. Re-read the figure.");
}

const source: Source = {
  id: SHELLBENCH_ID,
  name: "ShellBench",
  url: POST,
  async scrape(ctx) {
    const [post, release] = await Promise.all([ctx.fetchText(`${POST}.md`), ctx.fetchText(`${RELEASE}.md`)]);
    const figure = await fetch(TABLE_FIGURE, { signal: AbortSignal.timeout(60_000) });
    if (!figure.ok) throw new Error(`ShellBench results table: HTTP ${figure.status}`);
    checkStudy(
      post,
      release,
      createHash("sha256")
        .update(Buffer.from(await figure.arrayBuffer()))
        .digest("hex"),
    );
    return { ...shellBenchResult(), raw: { "december-update.md": post } };
  },
};
export default source;
