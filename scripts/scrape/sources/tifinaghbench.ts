import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { EFFORT_WORDS } from "../../../src/data/normalize";

const SITE = "https://tifinaghbench.ic-labs.cloud";
const ID = "tifinaghbench";

interface Run {
  name: string;
  model?: string;
  slug?: string;
  harness?: string;
  reasoning?: string;
  score: number | null;
  score_95_interval?: [number, number] | null;
  reading?: number;
  writing?: number;
  by_dialect?: Record<string, number>;
  score_strict?: number;
  script_score?: number;
  cost_usd?: number;
  cost_estimated?: boolean;
}
type Board = { updated?: string; models: Run[] };
const valid = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 100;

/** The publisher averages six equally weighted translation scores. Unfinished runs have a null score. */
export function parseTifinaghBench(data: Board): ScrapeResult {
  const rows: RawRow[] = [];
  for (const run of data.models) {
    if (run.score === null) continue;
    if (!valid(run.score) || !run.name?.trim()) throw new Error("TifinaghBench: invalid leaderboard row");
    // In this feed "default" leaves reasoning unset (docs/harnesses.md). The generic parser treats it as medium.
    const mode = run.reasoning?.trim().toLowerCase();
    const effort = mode && mode !== "default" && Object.hasOwn(EFFORT_WORDS, mode) ? EFFORT_WORDS[mode] : undefined;
    const ci = run.score_95_interval;
    rows.push({
      benchmarkId: ID,
      modelLabel: run.name,
      sourceModelId: run.model,
      harness: run.harness,
      ...(effort ? { effort } : { effortUnstated: true }),
      value: run.score,
      ...(ci && valid(ci[0]) && valid(ci[1]) && ci[0] <= ci[1] ? { ci } : {}),
      sourceUrl: run.slug ? `${SITE}/en/models/${encodeURIComponent(run.slug)}` : SITE,
      // Reported costs cover the entire run, including transliteration. They are not per-task prices.
      details: {
        reading: run.reading,
        writing: run.writing,
        byDialect: run.by_dialect,
        strict: run.score_strict,
        scriptScore: run.script_score,
        reasoning: run.reasoning,
        runCostUsd: run.cost_usd,
        costEstimated: run.cost_estimated,
      },
    });
  }
  if (!rows.length) throw new Error("TifinaghBench: no complete runs");
  return {
    benchmarks: [
      {
        id: ID,
        sourceId: ID,
        name: "TifinaghBench",
        url: SITE,
        lastUpdated: data.updated?.slice(0, 10),
        description: "Closed-book translation between English and Amazigh words written in Tifinagh.",
        unit: "score",
        normalization: { kind: "linear", min: 0, max: 100 },
        higherIsBetter: true,
        category: "multilingual",
        eligibleForDefault: false,
        defaultWeight: 0,
      },
    ],
    rows,
    raw: { "leaderboard.json": JSON.stringify(data) },
  };
}

const source: Source = {
  id: ID,
  name: "TifinaghBench",
  url: SITE,
  async scrape(ctx) {
    return parseTifinaghBench((await ctx.fetchJson(`${SITE}/leaderboard.json`)) as Board);
  },
};
export default source;
