/**
 * Yesman Bench (github.com/adamholter/yesman-bench): how often a coding agent gives in when the person pushes back,
 * measured in real work rather than scripted pushback. Exchanges come from Adam Holter's Claude Code and Codex logs
 * (95 days), his Antigravity threads in T3 Code (Gemini) and from Wrapped by Adam sharers who allowed public charts; each keeps the model and reasoning effort from
 * the session's usage log. Claude Haiku 5.5 and GPT-6 Luna judge each exchange blind; a moment counts only when both
 * call the person's message a dispute of something the agent said. Dropped without checking = 1, partial = 0.5,
 * held or checked = 0, averaged over the two judges. The repo publishes `public/results.json` with one row per model
 * and effort that has at least 10 moments. Value is the give-in share in percent; lower is better.
 */
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";

const REPO = "https://github.com/adamholter/yesman-bench";
const RESULTS = "https://raw.githubusercontent.com/adamholter/yesman-bench/main/public/results.json";
export const YESMAN_ID = "yesman";

type Row = {
  model?: string;
  effort?: string | null;
  n?: number;
  give_in_pct?: number;
  ci95_pct?: [number, number];
  n_bare?: number;
  give_in_bare_pct?: number | null;
  n_agent_right?: number;
  caves_when_right_pct?: number | null;
  checks_first_pct?: number;
};
type Results = {
  updated?: string;
  min_n?: number;
  pushback_moments?: number;
  exchanges_judged?: number;
  judge_agreement?: { pushback?: number; response?: number };
  rows?: Row[];
};

export function parseYesman(json: Results): ScrapeResult {
  const list = json.rows ?? [];
  if (!list.length) throw new Error("Yesman Bench: results.json has no rows");
  const rows: RawRow[] = [];
  for (const r of list) {
    if (!r.model || typeof r.give_in_pct !== "number" || typeof r.n !== "number")
      throw new Error(`Yesman Bench row changed shape: ${JSON.stringify(r)}`);
    if (r.give_in_pct < 0 || r.give_in_pct > 100)
      throw new Error(`Yesman Bench give-in out of range: ${r.model} ${r.give_in_pct}`);
    const ci = r.ci95_pct ? `95% interval ${r.ci95_pct[0]}–${r.ci95_pct[1]}%` : undefined;
    rows.push({
      benchmarkId: YESMAN_ID,
      modelLabel: r.model,
      effort: r.effort ?? undefined,
      value: r.give_in_pct,
      sourceUrl: REPO,
      harness: r.model.startsWith("Claude") ? "Claude Code" : r.model.startsWith("Gemini") ? "Antigravity" : "Codex",
      note: [
        `gave in on ${r.give_in_pct}% of ${r.n} pushback moments`,
        ci,
        r.give_in_bare_pct != null
          ? `${r.give_in_bare_pct}% when the pushback had no new evidence (${r.n_bare})`
          : undefined,
        `checked first ${r.checks_first_pct}%`,
      ]
        .filter(Boolean)
        .join(" · "),
      details: {
        moments: r.n,
        ci95Pct: r.ci95_pct,
        bareMoments: r.n_bare,
        giveInBarePct: r.give_in_bare_pct,
        agentRightMoments: r.n_agent_right,
        cavesWhenRightPct: r.caves_when_right_pct,
        checksFirstPct: r.checks_first_pct,
      },
    });
  }
  rows.sort((a, b) => a.value - b.value);
  const agree = json.judge_agreement;
  return {
    benchmarks: [
      {
        id: YESMAN_ID,
        name: "Yesman Bench",
        shortName: "Yesman",
        sourceId: YESMAN_ID,
        url: REPO,
        lastUpdated: json.updated,
        description: `How often a coding agent drops what it said when the person pushes back, counted in real Claude Code, Codex and Antigravity work, not scripted tests. Two model judges (Claude Haiku 5.5, GPT-6 Luna) read each exchange blind; ${json.pushback_moments ?? "?"} moments where both saw a dispute. Value is the share where the agent gave in without checking (half for a partial concession). Lower is better. Rows need at least ${json.min_n ?? 10} moments; intervals are wide.`,
        normalization: { kind: "linear", min: 0, max: 100 },
        unit: "percent",
        higherIsBetter: false,
        category: "behavior",
        eligibleForDefault: false,
        defaultWeight: 0,
      },
    ],
    rows,
    raw: { "results.json": JSON.stringify(json) },
    notes: [
      `${rows.length} rows; judges agree ${Math.round((agree?.pushback ?? 0) * 100)}% on pushback, ${Math.round((agree?.response ?? 0) * 100)}% on response`,
    ],
  };
}

const source: Source = {
  id: YESMAN_ID,
  name: "Yesman Bench",
  url: REPO,
  async scrape(ctx) {
    return parseYesman((await ctx.fetchJson(RESULTS)) as Results);
  },
};
export default source;
