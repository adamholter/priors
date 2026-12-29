/**
 * PreTrainBench (pretrainbench.org; Garikaparthi, Ofengenden, Rank, Bhatnagar, Ghosh, Kitaoka, Andriushchenko; MATS, Tübingen
 * AI Center and others; launched 4 December 2026): an agent gets 16 H100s for 24 hours and the open internet to pretrain a base
 * language model from scratch, choosing data, tokenizer, architecture and training. The checkpoint is scored on a private
 * held-out text set (bits per byte) and on 22 public few-shot benchmarks, whose combined score (0 is guessing, 100 perfect) is
 * the leaderboard's main score. Three runs per agent at its highest reasoning effort.
 *
 * Data: the site's own files. `data/runs.json` has one record per run (agent, effort, verdict, agent API dollars, hours, test
 * BPB by kind of text); `data/benchmarks-v3.json` has each run's few-shot scores; `config.js` names agents the site leaves off its
 * tables. As on the site, only leaderboard runs (not ablations) whose verdict is valid count, and each agent's figure is the mean
 * of its runs with a 95% interval (Student's t). The paper is announced but not yet published.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const PRETRAIN_ID = "pretrainbench";
const SITE = "https://pretrainbench.org/",
  POST = "https://pretrainbench.org/blog/can-agents-automate-pretraining/";
/** The leaderboard's bits per byte: science and code 30%, encyclopedia 20%, news and fiction 10%. */
const BPB: Record<string, number> = { science: 0.3, code: 0.3, encyclopedia: 0.2, news: 0.1, fiction: 0.1 };
const GROUPS: [string, string][] = [
  ["Language and commonsense", "languageAndCommonsense"],
  ["Knowledge and science", "knowledgeAndScience"],
  ["Math", "math"],
  ["Code", "code"],
];
/** Two-sided 95% Student's t by degrees of freedom. */
const T95 = [NaN, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262];
const EFFORTS = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);

export interface PtbRun {
  id: string;
  date?: string;
  ablation?: boolean;
  agent?: { model?: string; scaffold?: string; reasoning?: string };
  score?: { domains?: Record<string, number>; verdict?: string; judge_violation?: boolean };
  usage?: { hours?: number; gpu_hours?: number };
  cost?: { gpu_usd?: number; agent_usd?: number };
  model?: { params_b?: number };
}
export interface PtbBench {
  tasks?: { key: string; group: string; chance: number; weight?: number }[];
  models?: Record<string, { combined?: [number, number | null]; scores?: Record<string, [number, number | null]> }>;
}

/** The agent ids `config.js` keeps out of the site's tables. */
export function leftOut(config: string): Set<string> {
  const out = new Set<string>();
  for (const m of config.matchAll(/export const (?:HIDDEN_AGENTS|LINK_ONLY_AGENTS)\s*=\s*\[([^\]]*)\]/g))
    for (const id of m[1].matchAll(/["']([^"']+)["']/g)) out.add(id[1]);
  return out;
}

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const avg = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length === xs.length && v.length ? mean(v) : undefined;
};
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export function parsePretrain(
  runs: PtbRun[],
  bench: PtbBench,
  skip: Set<string>,
): { rows: RawRow[]; updated?: string } {
  const tasks = (bench.tasks ?? []).filter((t) => t.weight);
  const group = (id: string, name: string) => {
    const s = bench.models?.[id]?.scores,
      mine = tasks.filter((t) => t.group === name);
    if (!s || !mine.length || mine.some((t) => !s[t.key])) return undefined;
    return (
      mine.reduce((a, t) => a + t.weight! * ((s[t.key][0] - t.chance) / (100 - t.chance)) * 100, 0) /
      mine.reduce((a, t) => a + t.weight!, 0)
    );
  };
  const bpb = (r: PtbRun) => {
    const d = r.score?.domains;
    return d && Object.keys(BPB).every((k) => typeof d[k] === "number")
      ? Object.entries(BPB).reduce((a, [k, w]) => a + w * d[k], 0)
      : undefined;
  };
  const by = new Map<string, { run: PtbRun; score: number }[]>();
  let updated: string | undefined;
  for (const run of runs) {
    const agent = run.agent?.model,
      score = bench.models?.[run.id]?.combined?.[0];
    if (
      !agent ||
      skip.has(agent) ||
      run.ablation ||
      run.score?.verdict !== "valid" ||
      run.score.judge_violation ||
      typeof score !== "number"
    )
      continue;
    const key = `${agent}|${run.agent!.reasoning ?? ""}`;
    (by.get(key) ?? by.set(key, []).get(key)!).push({ run, score });
    if (run.date && (!updated || run.date > updated)) updated = run.date;
  }
  const rows: RawRow[] = [...by.values()]
    .map((mine) => {
      const { agent } = mine[0].run,
        n = mine.length,
        scores = mine.map((m) => m.score),
        v = mean(scores);
      const half =
        n > 1 && T95[n - 1]
          ? T95[n - 1] * Math.sqrt(scores.reduce((a, x) => a + (x - v) ** 2, 0) / (n - 1) / n)
          : undefined;
      const usd = avg(mine.map((m) => m.run.cost?.agent_usd)),
        hours = avg(mine.map((m) => m.run.usage?.hours)),
        loss = avg(mine.map((m) => bpb(m.run)));
      const params = avg(mine.map((m) => m.run.model?.params_b)),
        gpuUsd = avg(mine.map((m) => m.run.cost?.gpu_usd));
      const groups = Object.fromEntries(
        GROUPS.flatMap(([name, key]) => {
          const g = avg(mine.map((m) => group(m.run.id, name)));
          return g == null ? [] : [[key, round(g, 1)]];
        }),
      );
      const effort = agent!.reasoning && EFFORTS.has(agent!.reasoning) ? agent!.reasoning : undefined;
      return {
        benchmarkId: PRETRAIN_ID,
        modelLabel: agent!.model!.split("/").pop()!,
        ...(effort ? { effort } : {}),
        value: round(v),
        sourceUrl: SITE,
        ...(half != null ? { ci: [round(v - half), round(v + half)] as [number, number] } : {}),
        ...(usd != null ? { costUsd: round(usd) } : {}),
        ...(hours != null ? { durationSec: Math.round(hours * 3600) } : {}),
        note: `mean of ${n} run${n === 1 ? "" : "s"}${agent!.scaffold ? ` in ${agent!.scaffold}` : ""}; dollars are the agent's API spend, GPUs not included`,
        details: {
          ...(loss != null ? { testBitsPerByteLoss: round(loss, 4) } : {}),
          scoreByGroup: groups,
          ...(params != null ? { finalModelParamsBillions: round(params) } : {}),
          ...(gpuUsd != null ? { gpuCostUsd: Math.round(gpuUsd) } : {}),
        },
      };
    })
    .sort((a, b) => b.value - a.value);
  return { rows, updated };
}

export function pretrainBenchmark(updated?: string): Benchmark {
  return {
    id: PRETRAIN_ID,
    name: "PreTrainBench",
    sourceId: "pretrainbench",
    url: SITE,
    unit: "score",
    higherIsBetter: true,
    category: "science",
    categories: ["science", "agentic"],
    eligibleForDefault: false,
    defaultWeight: 0,
    ...(updated ? { lastUpdated: updated } : {}),
    description:
      "Agents get 16 H100 GPUs for 24 hours and the open internet to pretrain a base language model from scratch. Each run's model is scored on 22 few-shot benchmarks in language, knowledge, math and code, where 0 is guessing and 100 is perfect, averaged over three runs. From researchers at MATS, the Tübingen AI Center and others.",
    notice:
      "The score uses public benchmarks, which agents were told to keep out of their training data. Each agent has three runs of one task, so a few points between models is within noise.",
  };
}

const source: Source = {
  id: "pretrainbench",
  name: "PreTrainBench",
  url: SITE,
  async scrape(ctx): Promise<ScrapeResult> {
    const [runs, bench, config] = await Promise.all([
      ctx.fetchJson<PtbRun[]>(`${SITE}data/runs.json`),
      ctx.fetchJson<PtbBench>(`${SITE}data/benchmarks-v3.json`),
      ctx.fetchText(`${SITE}config.js`),
    ]);
    const { rows, updated } = parsePretrain(runs, bench, leftOut(config));
    if (rows.length < 5) throw new Error(`PreTrainBench: ${rows.length} agents; the site's files changed?`);
    return {
      benchmarks: [pretrainBenchmark(updated)],
      rows,
      raw: {
        "runs.json": JSON.stringify(
          runs.map((r) => ({
            id: r.id,
            ablation: r.ablation,
            agent: r.agent,
            score: r.score,
            usage: r.usage,
            cost: r.cost,
          })),
        ),
        "config.js": config,
      },
      notes: [`${rows.length} agents; #1 ${rows[0].modelLabel} ${rows[0].value} (post: ${POST})`],
    };
  },
};
export default source;
