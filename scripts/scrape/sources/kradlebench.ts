/**
 * KradleBench (kradle.ai, Kradle): models play Minecraft games against and alongside each other in real time, 345 runs each, scored
 * 0 to 100 overall and in five categories (Collaboration, Economy, Conflict, Logic, Creativity). A skilled human, SethBling, plays the
 * same games; his score goes in the notice, not a row.
 *
 * The home page streams two `models` arrays in its RSC payload: the leaderboard (overall plus each category, keyed by the page's
 * internal names) and the cost chart (cost per run, median latency, runs). Rows join on `modelSlug`, whose last word is the reasoning
 * effort when one was set ("gpt-6-2-sol-standard-medium", "gemma-4-31b-coreweave-none"). A new category fails the scrape until named.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { extractKeyed, rscText } from "./_rsc";

const PAGE = "https://www.kradle.ai/";
export const KRADLE_ID = "kradlebench";

/** The leaderboard's category keys, with the name and page the site shows for each. */
const CATEGORIES: Record<string, { suffix: string; label: string; page: string }> = {
  collaboration: { suffix: "collaboration", label: "Collaboration", page: "collaboration" },
  strategy: { suffix: "economy", label: "Economy", page: "economy" },
  survival: { suffix: "conflict", label: "Conflict", page: "conflict" },
  logic: { suffix: "logic", label: "Logic", page: "logic" },
  creative: { suffix: "creativity", label: "Creativity", page: "creativity" },
};
const HUMANS = new Set(["sethbling"]);
const EFFORT = /-(none|minimal|low|medium|high|xhigh|max)$/;

type Board = {
  modelSlug: string;
  overall: number;
  cat?: { name?: string; provider?: string };
  directions?: Record<string, { score: number }>;
};
type Cost = { modelSlug: string; costPerRunUsd?: number; latencyMedianS?: number; runs?: number; partial?: boolean };

export function parseKradle(html: string): { benchmarks: Benchmark[]; rows: RawRow[]; boards: Board[] } {
  const arrays = extractKeyed<unknown[]>(rscText(html), "models").filter(
    (a) => Array.isArray(a) && (a[0] as Board | undefined)?.modelSlug,
  );
  const boards = arrays.find((a) => (a[0] as Board).directions) as Board[] | undefined;
  if (!boards?.length) throw new Error("KradleBench: leaderboard not found in the page data");
  const costs = new Map(
    ((arrays.find((a) => "costPerRunUsd" in (a[0] as object)) ?? []) as Cost[]).map((c) => [c.modelSlug, c]),
  );
  for (const b of boards)
    for (const k of Object.keys(b.directions ?? {}))
      if (!(k in CATEGORIES)) throw new Error(`KradleBench: new category "${k}"; name it in CATEGORIES`);
  const human = boards.find((b) => HUMANS.has(b.modelSlug)),
    models = boards.filter((b) => !HUMANS.has(b.modelSlug) && b.cat?.name);
  const said = (score?: number) =>
    human && typeof score === "number" ? `SethBling, a skilled human player, scores ${score} here.` : "";
  const base = {
    sourceId: "kradlebench",
    unit: "score",
    higherIsBetter: true,
    category: "games",
    categories: ["games", "agentic"],
    eligibleForDefault: false,
    defaultWeight: 0,
    versionPolicy: { kind: "fresh" },
  } satisfies Partial<Benchmark>;
  const benchmarks: Benchmark[] = [
    {
      ...base,
      id: KRADLE_ID,
      name: "KradleBench",
      shortName: "KradleBench",
      url: PAGE,
      variantLabel: "Overall",
      description:
        "Models play Minecraft games with and against each other in real time: collaboration, economy, conflict, logic and creativity. A 0 to 100 score from 345 runs per model.",
      ...(said(human?.overall) ? { notice: said(human?.overall) } : {}),
    },
  ];
  const rows: RawRow[] = [];
  const row = (benchmarkId: string, b: Board, value: number, url: string): RawRow => {
    const c = costs.get(b.modelSlug),
      effort = b.modelSlug.match(EFFORT)?.[1];
    return {
      benchmarkId,
      modelLabel: b.cat!.name!,
      value,
      sourceUrl: url,
      ...(effort ? { effort } : {}),
      ...(benchmarkId === KRADLE_ID && typeof c?.costPerRunUsd === "number" ? { costUsd: c.costPerRunUsd } : {}),
      note: `slug ${b.modelSlug}${c?.runs ? ` · ${c.runs} runs` : ""}${c?.partial ? " · partial" : ""}`,
      details: {
        provider: b.cat?.provider,
        slug: b.modelSlug,
        runs: c?.runs,
        latencyMedianS: c?.latencyMedianS,
        partial: c?.partial,
      },
    };
  };
  for (const b of models) rows.push(row(KRADLE_ID, b, b.overall, PAGE));
  for (const [key, cat] of Object.entries(CATEGORIES)) {
    const id = `${KRADLE_ID}-${cat.suffix}`,
      url = `https://www.kradle.ai/bench/${cat.page}`,
      mine = models.filter((b) => typeof b.directions?.[key]?.score === "number");
    if (!mine.length) continue;
    const notice = said(human?.directions?.[key]?.score);
    benchmarks.push({
      ...base,
      id,
      name: `KradleBench: ${cat.label}`,
      shortName: cat.label,
      url,
      variantLabel: cat.label,
      variantOf: KRADLE_ID,
      description: `KradleBench's ${cat.label.toLowerCase()} games in Minecraft, scored 0 to 100.`,
      ...(notice ? { notice } : {}),
    });
    for (const b of mine) rows.push(row(id, b, b.directions![key].score, url));
  }
  return { benchmarks, rows, boards };
}

const source: Source = {
  id: "kradlebench",
  name: "KradleBench · kradle.ai",
  url: PAGE,
  // The RSC payload's build id (`"b":"_L0J3R4eywh6RCTHFbGjP"`) is new with every kradle.ai deploy; it carries no score.
  strip: String.raw`\\*"b\\*":\\*"[A-Za-z0-9_-]{20,22}\\*"`,
  async scrape(ctx): Promise<ScrapeResult> {
    const html = await ctx.fetchText(PAGE);
    const { benchmarks, rows, boards } = parseKradle(html),
      count = (id: string) => rows.filter((r) => r.benchmarkId === id).length;
    if (count(KRADLE_ID) < 10) throw new Error("KradleBench: fewer than 10 models on the leaderboard");
    return {
      benchmarks,
      rows,
      raw: { "leaderboard.json": JSON.stringify(boards) },
      notes: [benchmarks.map((b) => `${b.id}: ${count(b.id)}`).join(", ")],
    };
  },
};
export default source;
