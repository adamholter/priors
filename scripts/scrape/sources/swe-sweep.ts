/**
 * SWE-sweep (swesweep.com, Meta Superintelligence Labs with Harvard, UW and Stanford): an agent gets a real repository holding many
 * bugs at once, with no hint of what or where they are, and must find and fix as many as it can. 4.1k bugs across 100 repositories in
 * 22 languages, each fix checked against the hidden tests of the pull request that fixed it, plus the repo's own suite for regressions.
 * Every row runs in mini-SWE-agent.
 *
 * The home page's `#leaderboardTable` is server-rendered: each cell carries its exact value in `data-val` (the share of bugs resolved,
 * total USD, and USD, turns and tokens per repository). The model name shows the effort in parentheses ("Astra 6.2 (max)").
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

const PAGE = "https://swesweep.com/";
export const SWE_SWEEP_ID = "swe-sweep";
const COLUMNS = [
  "rank",
  "logo",
  "model",
  "agent",
  "resolved",
  "totalUsd",
  "usdPerRepo",
  "turnsPerRepo",
  "tokensPerRepo",
] as const;

export interface SweepRow {
  model: string;
  effort?: string;
  provider?: string;
  agent: string;
  resolved: number;
  totalUsd?: number;
  usdPerRepo?: number;
  turnsPerRepo?: number;
  tokensPerRepo?: number;
  href?: string;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
const num = (s?: string) => (s && s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) : undefined);

export function readSweep(html: string): { rows: SweepRow[]; updated?: string } {
  const table = html.match(/<table[^>]*id="leaderboardTable"[\s\S]*?<\/table>/)?.[0];
  if (!table) throw new Error("SWE-sweep: leaderboard table not found");
  const heads = [...(table.match(/<thead>[\s\S]*?<\/thead>/)?.[0] ?? "").matchAll(/<th\b/g)].length;
  if (heads !== COLUMNS.length)
    throw new Error(`SWE-sweep: the table has ${heads} columns, expected ${COLUMNS.length}`);
  const rows: SweepRow[] = [];
  for (const tr of table.matchAll(/<tr\b([^>]*)data-row([^>]*)>([\s\S]*?)<\/tr>/g)) {
    const attrs = tr[1] + tr[2],
      cells = [...tr[3].matchAll(/<td\b([^>]*)>/g)].map((m) => {
        const d = m[1].match(/\bdata-val="([^"]*)"/)?.[1];
        return d === undefined ? undefined : decode(d);
      });
    if (cells.length !== COLUMNS.length) throw new Error(`SWE-sweep: a row has ${cells.length} cells`);
    const v = Object.fromEntries(COLUMNS.map((c, i) => [c, cells[i]])) as Record<
      (typeof COLUMNS)[number],
      string | undefined
    >;
    const shown = v.model ?? "",
      m = shown.match(/^(.*?)\s*\(([^)]+)\)\s*$/),
      resolved = num(v.resolved);
    if (!shown || resolved === undefined) throw new Error(`SWE-sweep: unreadable row "${shown}"`);
    rows.push({
      model: m ? m[1] : shown,
      ...(m ? { effort: m[2].toLowerCase() } : {}),
      provider: attrs.match(/data-provider="([^"]*)"/)?.[1],
      agent: v.agent ?? "",
      resolved,
      totalUsd: num(v.totalUsd),
      usdPerRepo: num(v.usdPerRepo),
      turnsPerRepo: num(v.turnsPerRepo),
      tokensPerRepo: num(v.tokensPerRepo),
      href: attrs.match(/data-href="([^"]*)"/)?.[1],
    });
  }
  return { rows, updated: html.match(/Updated ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1] };
}

export function parseSweep(html: string): { benchmarks: Benchmark[]; rows: RawRow[] } {
  const { rows: list } = readSweep(html);
  const benchmarks: Benchmark[] = [
    {
      id: SWE_SWEEP_ID,
      name: "SWE-sweep",
      shortName: "SWE-sweep",
      sourceId: "swe-sweep",
      url: PAGE,
      unit: "percent",
      higherIsBetter: true,
      category: "coding",
      categories: ["coding", "agentic"],
      eligibleForDefault: false,
      defaultWeight: 0,
      description:
        "An agent gets a real repository with many bugs and no hint of what or where they are, and must find and fix as many as it can. Share of 4.1k bugs fixed across 100 repositories, checked against hidden tests.",
    },
  ];
  const rows: RawRow[] = list.map((r) => ({
    benchmarkId: SWE_SWEEP_ID,
    modelLabel: r.model,
    value: Math.round(r.resolved * 10000) / 100,
    sourceUrl: r.href ? new URL(r.href, PAGE).href : PAGE,
    ...(r.effort ? { effort: r.effort } : {}),
    ...(r.usdPerRepo !== undefined ? { costUsd: r.usdPerRepo } : {}),
    note: `${r.agent}${r.effort ? ` · ${r.effort}` : ""}`,
    details: {
      provider: r.provider,
      agent: r.agent,
      totalUsd: r.totalUsd,
      usdPerRepo: r.usdPerRepo,
      turnsPerRepo: r.turnsPerRepo,
      tokensPerRepo: r.tokensPerRepo,
    },
  }));
  return { benchmarks, rows };
}

const source: Source = {
  id: "swe-sweep",
  name: "SWE-sweep · swesweep.com",
  url: PAGE,
  async scrape(ctx): Promise<ScrapeResult> {
    const html = await ctx.fetchText(PAGE);
    const { benchmarks, rows } = parseSweep(html),
      { updated } = readSweep(html);
    if (rows.length < 10) throw new Error("SWE-sweep: fewer than 10 rows");
    return {
      benchmarks,
      rows,
      raw: { "leaderboard.html": html.match(/<table[^>]*id="leaderboardTable"[\s\S]*?<\/table>/)![0] },
      notes: [`${rows.length} rows${updated ? `, updated ${updated}` : ""}`],
    };
  },
};
export default source;
