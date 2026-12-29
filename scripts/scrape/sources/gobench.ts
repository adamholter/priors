/**
 * GoBench (Roland Gao): models play full 9x9 Go games against a ladder of KataGo bots through a multi-turn API, with
 * no tools. One Elo per model and reasoning setting from a joint Bradley–Terry fit anchored at random play = 0.
 * The publisher's machine-readable summary is `log/summary/benchmark.json`; only Track 1 (models) is kept, and the
 * publisher already limits it to configurations with at least 14 scored games. Track 2 (Go engines) is skipped.
 */
import type { Effort, RawRow, ScrapeResult, Source } from "../../../src/data/types";

const PAGE = "https://rolandgao.com/blog/gobench/";
const DATA = "https://raw.githubusercontent.com/RolandGao/gobench/main/log/summary/benchmark.json";
export const GOBENCH_ID = "gobench";

type Result = {
  player?: string;
  model?: string;
  api_model_id?: string;
  reasoning_setting?: string;
  elo?: number;
  ci95_low?: number;
  ci95_high?: number;
  games_attempted?: number;
  games_scored?: number;
  wins?: number;
  draws?: number;
  losses?: number;
  cost_usd_per_move?: number;
  seconds_per_move?: number;
  run_url?: string;
};
type Reference = { label?: string; elo?: number };
export type GoBenchData = {
  ratings_as_of?: string;
  leaderboard_url?: string;
  tracks?: { id?: number; name?: string; references?: Reference[]; results?: Result[] }[];
};

const EFFORTS: Record<string, Effort> = {
  low: "low",
  medium: "medium",
  high: "high",
  "extra high": "xhigh",
  xhigh: "xhigh",
  max: "max",
};

export function parseGoBench(data: GoBenchData): ScrapeResult {
  const track = data.tracks?.find((t) => t.id === 1);
  if (!track?.results?.length) throw new Error("GoBench: Track 1 results not found");
  const rows: RawRow[] = [];
  for (const r of track.results) {
    if (!r.model || typeof r.elo !== "number" || !Number.isFinite(r.elo))
      throw new Error(`GoBench row changed shape: ${JSON.stringify(r)}`);
    const setting = (r.reasoning_setting ?? "").trim().toLowerCase();
    const effort = EFFORTS[setting];
    if (setting && !effort)
      throw new Error(`GoBench: unknown reasoning setting "${r.reasoning_setting}" for ${r.model}`);
    rows.push({
      benchmarkId: GOBENCH_ID,
      modelLabel: r.model,
      effort,
      value: Math.round(r.elo * 10) / 10,
      sourceUrl: r.run_url || PAGE,
      sourceModelId: r.api_model_id,
      ci:
        typeof r.ci95_low === "number" && typeof r.ci95_high === "number"
          ? [Math.round(r.ci95_low * 10) / 10, Math.round(r.ci95_high * 10) / 10]
          : undefined,
      note: [
        `${r.wins}-${r.draws}-${r.losses} (W-D-L) in ${r.games_scored} games`,
        typeof r.cost_usd_per_move === "number"
          ? `$${r.cost_usd_per_move.toFixed(3)} and ${Math.round(r.seconds_per_move ?? 0)}s per move`
          : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      details: {
        games: r.games_scored,
        gamesAttempted: r.games_attempted,
        wins: r.wins,
        draws: r.draws,
        losses: r.losses,
        costPerMoveUsd: r.cost_usd_per_move,
        secondsPerMove: r.seconds_per_move,
        player: r.player,
      },
    });
  }
  rows.sort((a, b) => b.value - a.value);
  const refs = (track.references ?? [])
    .filter((x) => x.label && typeof x.elo === "number")
    .map((x) => `${x.label} ${Math.round(x.elo!)}`);
  return {
    benchmarks: [
      {
        id: GOBENCH_ID,
        name: "GoBench",
        sourceId: "gobench",
        url: data.leaderboard_url || PAGE,
        lastUpdated: data.ratings_as_of?.slice(0, 10),
        description: `Models play full games of 9x9 Go against a ladder of KataGo bots, with no tools and the game so far in the conversation. One Elo per model and reasoning setting, with random play at 0${refs.length ? ` and KataGo between ${refs.join(" and ")}` : ""}. From Roland Gao.`,
        unit: "elo",
        higherIsBetter: true,
        category: "games",
        eligibleForDefault: false,
        defaultWeight: 0,
      },
    ],
    rows,
    raw: { "benchmark.json": JSON.stringify(data) },
    notes: [`${rows.length} model setups, ratings as of ${data.ratings_as_of?.slice(0, 10) ?? "?"}`],
  };
}

const source: Source = {
  id: "gobench",
  name: "GoBench",
  url: PAGE,
  async scrape(ctx) {
    return parseGoBench(await ctx.fetchJson<GoBenchData>(DATA));
  },
};
export default source;
