/**
 * Colleague-bench (zavo.ai/colleague-bench, Zavo; Can Zehebi and Ilkan Gezer, Nov 2026): how well an AI agent works with
 * the people around it. The agent sits in a simulated company (206 colleagues, 29 teams, nine apps such as Slack, Gmail,
 * Calendar and Jira, 61 tools) and must decide whether to ask, whom, where, when, and what to do when an answer is late,
 * wrong or never comes. 100 private tasks: 55 single requests, 30 hard cases, 15 full shifts. Colleagues answer from fixed
 * reply tables (a model only picks which reply a message triggers). 1,422 checks read every message and change, 655 of
 * them required; 328 ask a judge model whether a message says a given thing. Every model ran each task twice at high
 * effort. Value is the mean weighted share of checks that hold; pass rate (every required check holds), cost, output
 * tokens, turns and tool calls per task are kept. The page prints the board as a list plus one hover card per model.
 */
import type { RawRow, Source } from "../../../src/data/types";
import { text } from "./_board";

const PAGE = "https://zavo.ai/colleague-bench";
export const COLLEAGUE_ID = "colleague-bench";

const num = (s: string | undefined) => (s == null || s === "" ? NaN : Number(s.replace(/[$,%\s]/g, "")));
const tokens = (s: string | undefined) => {
  const m = s?.match(/([\d.]+)\s*k/i);
  return m ? Math.round(Number(m[1]) * 1000) : num(s);
};

/** The cost table under the charts ("Model, Score, pass^2, Cost / task, Turns / task, ..."), by model name. Added 2026-12-12; turns per task live only here. */
function costTable(html: string): Map<string, Record<string, string>> {
  const out = new Map<string, Record<string, string>>();
  const table = html.match(/<table class="[^"]*hb-cost-table[^"]*">[\s\S]*?<\/table>/)?.[0];
  if (!table) return out;
  const heads = [...(table.match(/<thead>[\s\S]*?<\/thead>/)?.[0] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map(
    (m) => text(m[1]),
  );
  for (const tr of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((m) => text(m[1]));
    if (cells.length === heads.length && cells[0])
      out.set(cells[0], Object.fromEntries(heads.map((h, i) => [h, cells[i]])));
  }
  return out;
}

/** A row attribute holding a fraction ("0.65"), as a percent. */
const pctAttr = (li: string, name: string) => {
  const v = num(new RegExp(`\\b${name}="([\\d.]+)"`).exec(li)?.[1]);
  return Number.isFinite(v) ? +(v * 100).toFixed(1) : NaN;
};

export function parseColleagueBench(html: string): RawRow[] {
  // `<ol class="hb-board">` until 2026-12-12, `<ol class="hb-board bp-board">` since.
  const board = html.match(/<ol class="hb-board(?: [^"]*)?"[\s\S]*?<\/ol>/)?.[0];
  if (!board) throw new Error("Colleague-bench page has no results board");
  const cards = new Map<string, Record<string, string>>();
  for (const m of html.matchAll(/<div class="hb-tip"[^>]*>([\s\S]*?)<\/dl>/g)) {
    const name = text(m[1].match(/<p class="hb-tip-name">([\s\S]*?)<\/p>/)?.[1] ?? "");
    const fields: Record<string, string> = {};
    for (const f of m[1].matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) fields[text(f[1])] = text(f[2]);
    if (name) cards.set(name, fields);
  }
  const table = costTable(html);
  const rows: RawRow[] = [];
  for (const li of board.split(/<li\b/).slice(1)) {
    const name = text(li.match(/<span class="hb-board-name">([\s\S]*?)<\/span>/)?.[1] ?? "");
    const valueText = text(li.split('class="hb-board-value"')[1]?.split('class="hb-board-passes"')[0] ?? "");
    const score = num(valueText.match(/score\s*([\d.]+)%/)?.[1]);
    const ci = valueText.match(/interval\s*([\d.]+)%\s*to\s*([\d.]+)%/);
    // Pass rate (pass@1, the share of runs that pass): a printed column until 2026-12-12, since then the row's `data-pass1`, beside
    // `data-passk` (pass^2, both runs pass) and `data-passatk` (pass@2, at least one run passes).
    const printed = num(text(li.split('class="hb-board-passes"')[1] ?? "").match(/([\d.]+)%/)?.[1]);
    const passes = Number.isFinite(printed) ? printed : pctAttr(li, "data-pass1");
    if (!name || !Number.isFinite(score) || !Number.isFinite(passes))
      throw new Error(`Colleague-bench row changed shape: ${text(li).slice(0, 160)}`);
    if (score < 0 || score > 100) throw new Error(`Colleague-bench score out of range: ${name} ${score}`);
    const c = { ...table.get(name), ...cards.get(name) };
    if (c["Mean score"] && num(c["Mean score"]) !== score)
      throw new Error(`Colleague-bench card and board disagree for ${name}`);
    const cost = num(c["Cost / task"]),
      out = tokens(c["Output tokens / task"]),
      turns = num(c["Turns / task"]),
      tools = num(c["Tool calls / task"]);
    const fin = (v: number) => (Number.isFinite(v) ? v : undefined);
    rows.push({
      benchmarkId: COLLEAGUE_ID,
      modelLabel: name,
      effort: "high",
      value: score,
      sourceUrl: PAGE,
      costUsd: fin(cost),
      note: [
        `mean score ${score}%`,
        ci ? `95% interval ${ci[1]}–${ci[2]}%` : undefined,
        `passed ${passes}% of runs`,
        Number.isFinite(cost) ? `$${cost} per task` : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      details: {
        passPct: passes,
        passBothPct: fin(pctAttr(li, "data-passk")),
        passAnyPct: fin(pctAttr(li, "data-passatk")),
        ci95Pct: ci ? [Number(ci[1]), Number(ci[2])] : undefined,
        outputTokensPerTask: fin(out),
        turnsPerTask: fin(turns),
        toolCallsPerTask: fin(tools),
      },
    });
  }
  if (rows.length < 5) throw new Error(`Colleague-bench board has only ${rows.length} rows`);
  return rows;
}

const source: Source = {
  id: COLLEAGUE_ID,
  name: "Colleague-bench",
  url: PAGE,
  // Zavo stamps each deploy of its site into the page head (build-number, build-version): a redeploy is not a new result.
  strip: String.raw`<meta name="build-(?:number|version)" content="[^"]*">`,
  async scrape(ctx) {
    const html = await ctx.fetchText(PAGE);
    const rows = parseColleagueBench(html);
    // The first date is the article's byline; the page dates each later change to the results after it.
    const [byline, ...changes] = [...html.matchAll(/<time datetime="(20\d\d-\d\d-\d\d)"/g)].map((m) => m[1]);
    const lastUpdated = changes
      .filter((d) => d > byline)
      .sort()
      .at(-1);
    return {
      benchmarks: [
        {
          id: COLLEAGUE_ID,
          name: "Colleague-bench",
          shortName: "Colleague",
          sourceId: this.id,
          url: PAGE,
          lastUpdated,
          description:
            "Zavo's test of how well an AI agent works with colleagues: 100 private tasks inside a simulated company (206 people, 29 teams, Slack, Gmail, Calendar, Jira and more) where it must work out whether to ask, whom, where and when, and follow up when answers are late, wrong or missing. Colleagues reply from fixed tables. Value is the mean share of weighted checks that hold over two runs at high effort.",
          unit: "percent" as const,
          higherIsBetter: true,
          category: "agentic" as const,
          normalization: { kind: "linear" as const, min: 0, max: 100 },
          eligibleForDefault: true,
          defaultWeight: 0,
        },
      ],
      rows,
      raw: { "colleague-bench.html": html },
      notes: [`${rows.length} models`],
    };
  },
};
export default source;
