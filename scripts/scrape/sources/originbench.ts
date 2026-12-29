/**
 * OriginBench 1.0 (DataOrigin): 112 repository-scale coding tasks. The agent gets a whole real repository and a
 * behavioural target (a newer release, a bug fix, another implementation's exact output, a feature, a port to another
 * language); hidden tests grade the final code and only a perfect score counts. Each model ran in its vendor's own CLI
 * agent at medium effort, up to 5 runs per task. The results page loads `/benchmarks/originbench-data.js`, which the
 * publisher calls the leaderboard's single source of truth: `window.OB = { tasks, runs, langs, models: [...] }`.
 * Value is pass@5: the share of the 112 tasks with at least one graded run scoring exactly 1.0.
 */
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";

const PAGE = "https://dataorigin.ai/benchmarks/originbench";
const DATA = "https://dataorigin.ai/benchmarks/originbench-data.js";
export const ORIGINBENCH_ID = "originbench-1.0";

type Model = {
  name?: string;
  runs?: string;
  solid?: number;
  part?: number;
  none?: number;
  any?: number;
  anyTasks?: number;
};
type OB = { tasks?: number; runs?: number; langs?: number; models?: Model[] };

/** The file is a JS object literal (unquoted keys), not JSON: quote the keys, then parse. */
export function readOB(js: string): OB {
  const m = js.match(/window\.OB\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
  if (!m) throw new Error("OriginBench: window.OB not found in data file");
  const json = m[1].replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(json) as OB;
}

export function parseOriginBench(js: string): ScrapeResult {
  const ob = readOB(js);
  const tasks = ob.tasks;
  const list = ob.models ?? [];
  if (!tasks || !list.length) throw new Error("OriginBench: data file has no tasks or models");
  const rows: RawRow[] = [];
  for (const r of list) {
    if (!r.name || typeof r.any !== "number" || typeof r.anyTasks !== "number")
      throw new Error(`OriginBench row changed shape: ${JSON.stringify(r)}`);
    if (r.any < 0 || r.any > 100) throw new Error(`OriginBench pass@5 out of range: ${r.name} ${r.any}`);
    const [graded, total] = (r.runs ?? "").split("/").map((s) => Number(s.trim()));
    rows.push({
      benchmarkId: ORIGINBENCH_ID,
      modelLabel: r.name,
      effort: "medium",
      value: r.any,
      sourceUrl: PAGE,
      note: [
        `solved ${r.anyTasks} of ${tasks} tasks at least once in up to 5 runs`,
        r.solid != null ? `${r.solid} on every graded run, ${r.part} on some, ${r.none} never` : undefined,
        r.runs ? `${r.runs.replace(/\s+/g, " ")} runs graded` : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      details: {
        tasksSolved: r.anyTasks,
        tasks,
        solvedEveryRun: r.solid,
        solvedSomeRuns: r.part,
        neverSolved: r.none,
        gradedRuns: Number.isFinite(graded) ? graded : undefined,
        runs: Number.isFinite(total) ? total : undefined,
      },
    });
  }
  rows.sort((a, b) => b.value - a.value);
  return {
    benchmarks: [
      {
        id: ORIGINBENCH_ID,
        name: "OriginBench 1.0",
        shortName: "OriginBench",
        sourceId: "originbench",
        url: PAGE,
        version: "1.0",
        description: `${tasks} coding tasks on whole real repositories in ${ob.langs ?? 20} languages: evolve a repo to its next release, fix a bug, match another implementation byte for byte, build a feature or port to another language. Hidden tests grade the final code and only a perfect score counts. Share of tasks solved in at least one of up to 5 runs, each model in its vendor's own CLI agent at medium effort. From DataOrigin.`,
        notice:
          "Not every model got all 5 runs on every task; a task with no graded run counts as unsolved, so models run less often can score lower than they would.",
        normalization: { kind: "linear", min: 0, max: 100 },
        unit: "percent",
        higherIsBetter: true,
        category: "coding",
        categories: ["coding", "agentic"],
        eligibleForDefault: false,
        defaultWeight: 0,
      },
    ],
    rows,
    raw: { "originbench-data.js": js },
    notes: [`${rows.length} models, ${tasks} tasks, ${ob.runs ?? "?"} graded runs`],
  };
}

const source: Source = {
  id: "originbench",
  name: "OriginBench",
  url: PAGE,
  async scrape(ctx) {
    return parseOriginBench(await ctx.fetchText(DATA));
  },
};
export default source;
