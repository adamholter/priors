/**
 * TasteBench Visual Design (Taste Labs, tastelabs.com/benchmark, released 2026-12-18): eight models design websites, web apps and slide
 * decks from 28 briefs, and 60 designers vote blind between pairs (5,577 votes, a Bradley-Terry Elo with 1000 as the baseline). Each model
 * is rated at three context levels: the prompt alone, a designer's world (creative direction, content and references a designer curated)
 * and its own world (it writes that direction first). Professional designers' own designs are rated on the same scale.
 *
 * The page draws its chart from an inline script: `NAMES` maps a letter to a model, `WK` a letter to a context, and `TASKS` holds one
 * board per task type, each a string of bars such as "Gp1217" (model G, context p, Elo 1217). The main board is the prompt-only Elo across
 * all tasks, the one context every model ran; the other contexts and the per-task boards are its views. A new task type or context fails
 * the scrape until it is named here. The human designs are the bar the page measures against, so they go in each board's notice, not a row.
 */
import * as ts from "typescript";
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { readJsLiteral } from "../js-literal";

const PAGE = "https://tastelabs.com/benchmark";
export const TASTEBENCH_ID = "tastebench-visual-design";

/** Task types the page publishes (its `TASKS` keys), with the view each becomes. "all" is every brief. */
const TASK_VIEWS: Record<string, { suffix: string; label: string } | null> = {
  all: null,
  web: { suffix: "web-apps", label: "Web apps, prompt only" },
  site: { suffix: "websites", label: "Websites, prompt only" },
  deck: { suffix: "slides", label: "Slides, prompt only" },
};
/** Context levels (the page's `WK` values), with the view each becomes across all tasks. */
const CONTEXT_VIEWS: Record<string, { suffix: string; label: string } | null> = {
  prompt: null,
  designer: { suffix: "designer-world", label: "Designer's world" },
  models: { suffix: "own-world", label: "Model's own world" },
  human: null,
};

type Data = ReturnType<typeof readJsLiteral>;

/** The page's inline chart script: the `<script>` without a src that declares `TASKS` (the streamed page data carries an escaped copy). */
export function chartScript(html: string): string {
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))
    if (!/^\s*self\.__next_f/.test(m[1]) && /\bconst TASKS\s*=/.test(m[1]) && /\bconst NAMES\s*=/.test(m[1]))
      return m[1];
  throw new Error("TasteBench: chart script not found on the page");
}

/** The literal value of each `const` named in `names`, wherever it is declared in the script. */
function constants(js: string, names: string[]): Record<string, Data> {
  const file = ts.createSourceFile("chart.js", js, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS),
    out: Record<string, Data> = {};
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      names.includes(node.name.text) &&
      node.initializer &&
      !(node.name.text in out)
    )
      out[node.name.text] = readJsLiteral(node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(file);
  for (const n of names) if (!(n in out)) throw new Error(`TasteBench: ${n} not found in the chart script`);
  return out;
}

export interface TasteBar {
  task: string;
  model: string;
  context: string;
  elo: number;
}

export function readTasteBench(html: string): TasteBar[] {
  const { NAMES, WK, TASKS } = constants(chartScript(html), ["NAMES", "WK", "TASKS"]) as {
    NAMES: Record<string, [string, string]>;
    WK: Record<string, string>;
    TASKS: Record<string, { rows?: string }>;
  };
  const bars: TasteBar[] = [];
  for (const [task, board] of Object.entries(TASKS)) {
    if (!(task in TASK_VIEWS)) throw new Error(`TasteBench: new task type "${task}"; name it in TASK_VIEWS`);
    if (typeof board?.rows !== "string") throw new Error(`TasteBench: task "${task}" has no rows`);
    for (const bar of board.rows.trim().split(/\s+/)) {
      const m = bar.match(/^([A-Za-z])([A-Za-z])(\d+(?:\.\d+)?)$/);
      if (!m) throw new Error(`TasteBench: unreadable bar "${bar}"`);
      const model = NAMES[m[1]]?.[0],
        context = WK[m[2]];
      if (!model) throw new Error(`TasteBench: no model named for "${m[1]}"`);
      if (!context || !(context in CONTEXT_VIEWS))
        throw new Error(`TasteBench: new context "${context ?? m[2]}"; name it in CONTEXT_VIEWS`);
      bars.push({ task, model, context, elo: Number(m[3]) });
    }
  }
  return bars;
}

const BASE = {
  sourceId: "tastebench",
  url: PAGE,
  unit: "elo",
  higherIsBetter: true,
  category: "creative",
  categories: ["creative", "preference"],
  eligibleForDefault: false,
  defaultWeight: 0,
  versionPolicy: { kind: "fresh" },
} satisfies Partial<Benchmark>;

export function parseTasteBench(html: string): { benchmarks: Benchmark[]; rows: RawRow[] } {
  const bars = readTasteBench(html);
  const boards: { id: string; label: string; task: string; context: string }[] = [
    { id: TASTEBENCH_ID, label: "Prompt only", task: "all", context: "prompt" },
    ...Object.entries(CONTEXT_VIEWS).flatMap(([context, v]) =>
      v ? [{ id: `${TASTEBENCH_ID}-${v.suffix}`, label: v.label, task: "all", context }] : [],
    ),
    ...Object.entries(TASK_VIEWS).flatMap(([task, v]) =>
      v ? [{ id: `${TASTEBENCH_ID}-${v.suffix}`, label: v.label, task, context: "prompt" }] : [],
    ),
  ];
  const on = (task: string, context: string) => bars.filter((b) => b.task === task && b.context === context);
  const everyone = new Set(on("all", "prompt").map((b) => b.model));
  const benchmarks: Benchmark[] = [],
    rows: RawRow[] = [];
  for (const board of boards) {
    const mine = on(board.task, board.context),
      human = on(board.task, "human")[0]?.elo,
      main = board.id === TASTEBENCH_ID;
    if (!mine.length) continue;
    const missing = [...everyone].filter((m) => !mine.some((b) => b.model === m));
    const notice = [
      human ? `Professional designers' own designs score ${human} here.` : "",
      missing.length ? `${missing.join(", ")} ${missing.length > 1 ? "were" : "was"} run with the prompt only.` : "",
    ]
      .filter(Boolean)
      .join(" ");
    benchmarks.push({
      ...BASE,
      id: board.id,
      name: main ? "TasteBench Visual Design" : `TasteBench Visual Design: ${board.label}`,
      shortName: main ? "TasteBench" : board.label,
      description:
        "Models design websites, web apps and slide decks from 28 briefs, and designers vote blind between pairs of designs. A Bradley-Terry Elo with 1000 as the baseline.",
      variantLabel: board.label,
      ...(main ? {} : { variantOf: TASTEBENCH_ID }),
      ...(notice ? { notice } : {}),
    });
    for (const b of mine) rows.push({ benchmarkId: board.id, modelLabel: b.model, value: b.elo, sourceUrl: PAGE });
  }
  return { benchmarks, rows };
}

const source: Source = {
  id: "tastebench",
  name: "TasteBench Visual Design · tastelabs.com",
  url: PAGE,
  async scrape(ctx): Promise<ScrapeResult> {
    const html = await ctx.fetchText(PAGE);
    const { benchmarks, rows } = parseTasteBench(html),
      count = (id: string) => rows.filter((r) => r.benchmarkId === id).length;
    if (count(TASTEBENCH_ID) < 5) throw new Error("TasteBench: fewer than 5 models on the prompt-only board");
    return {
      benchmarks,
      rows,
      raw: { "chart.js": chartScript(html) },
      notes: [benchmarks.map((b) => `${b.id}: ${count(b.id)}`).join(", ")],
    };
  },
};
export default source;
