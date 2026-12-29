import { z } from "zod";
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { EFFORT_WORDS } from "../../../src/data/normalize";

const SITE = "https://siliconval.vercel.app/";
const ID = "siliconval";
const index = z.number().int().nonnegative();
const score = z.number().min(0).max(100);
const metric = z.number().nonnegative().nullable();
const board = z.object({
  cats: z.array(z.string()),
  tiers: z.array(z.string()),
  tasks: z.array(z.tuple([index, index, z.number().positive(), score])).min(1), // domain, tier, weight, human
  entries: z
    .array(
      z.object({
        name: z.string().min(1),
        group: z.string().min(1),
        org: z.string(),
        effort: z.string().optional(),
        basis: z.enum(["logged", "priced", "estimated"]),
        eci: z.number().nullish(),
      }),
    )
    .min(1),
  runs: z.array(z.tuple([index, index, score, metric, metric])).min(1), // entry, task, score, API dollars, seconds
});
type Board = z.infer<typeof board>;
// By model group (the page's `EFF`): the effort its runs used, and the author's estimates for the others. `score` is the
// estimate at each effort on the board's scale, `cost` and `time` are multiples of the runs' own. Until 2026-12-17 the page
// called it `EST` and gave each score as [score, margin]; the margins are gone.
const multiples = z.record(z.string(), z.number().positive());
const efforts = z.record(
  z.string(),
  z.object({
    base: z.string(),
    ladder: z.array(z.string()).min(1),
    score: z.record(z.string(), z.number().min(-100).max(100)),
    cost: multiples,
    time: multiples,
  }),
);
type Run = Board["runs"][number];
type Entry = Board["entries"][number] & { runs: Map<number, Run> };

const views = [
  { id: ID },
  { id: "siliconval-ai-ml", domain: "AI / ML", label: "AI/ML" },
  { id: "siliconval-systems", domain: "Systems", label: "Systems Engineering" },
  { id: "siliconval-security", domain: "Security", label: "Security" },
  { id: "siliconval-swe", domain: "SWE", label: "SWE" },
  { id: "siliconval-easy", tier: "easy", label: "Easy" },
  { id: "siliconval-medium", tier: "medium", label: "Medium" },
  { id: "siliconval-hard", tier: "hard", label: "Hard" },
  { id: "siliconval-solve", label: "Solve rate" },
];

function mean(values: (number | undefined)[]) {
  const present = values.filter((v) => v != null);
  return present.length ? present.reduce((s, v) => s + v, 0) / present.length : undefined;
}

/** Room above and below the human reference, the lengths of the scale's two halves. */
type Room = { above: number; below: number };
const toPoints = (v: number, r: Room) => (v * (v >= 0 ? r.above : r.below)) / 100;
const toScore = (points: number, r: Room) =>
  Math.max(-100, Math.min(100, (points * 100) / (points >= 0 ? r.above : r.below)));

// The scale uses every task in the slice, even when an entry is missing a run.
// Each metric then averages only its own available observations.
function scorer(tasks: { id: number; weight: number; human: number }[]) {
  const total = tasks.reduce((s, t) => s + t.weight, 0);
  const above = tasks.reduce((s, t) => s + t.weight * (100 - t.human), 0) / total;
  const below = tasks.reduce((s, t) => s + t.weight * t.human, 0) / total;
  return {
    room: { above, below },
    stats: ({ runs }: Entry) => {
      let n = 0,
        w = 0,
        diff = 0,
        wins = 0,
        cost = 0,
        cw = 0,
        seconds = 0,
        sw = 0;
      for (const { id, weight, human } of tasks) {
        const run = runs.get(id);
        if (!run) continue;
        const [, , value, usd, sec] = run;
        n++;
        w += weight;
        diff += weight * (value - human);
        if (value > human) wins += weight;
        if (usd != null) {
          cost += weight * usd;
          cw += weight;
        }
        if (sec != null) {
          seconds += weight * sec;
          sw += weight;
        }
      }
      if (!w) return;
      const adjusted = diff === 0 ? 0 : ((diff / w) * 100) / (diff > 0 ? above : below);
      return {
        adjusted,
        solve: (wins / w) * 100,
        cost: cw ? cost / cw : undefined,
        seconds: sw ? seconds / sw : undefined,
        n,
      };
    },
  };
}

export function parseSiliconVal(html: string): ScrapeResult {
  // Read the public leaderboard's JSON without executing its scripts.
  const payload = html.match(/\bconst\s+D\s*=\s*(\{[\s\S]*?\})\s*;/)?.[1];
  if (!payload) throw new Error("SiliconVal: missing leaderboard data");
  const data = board.parse(JSON.parse(payload));
  const tasks = data.tasks.map(([c, t, weight, human], id) => {
    if (!data.cats[c] || !data.tiers[t]) throw new Error("SiliconVal: invalid task classification");
    return { id, domain: data.cats[c], tier: data.tiers[t], weight, human };
  });
  const published = html.match(/\bconst\s+EFF\s*=\s*(\{[\s\S]*?\})\s*;/)?.[1];
  if (!published) throw new Error("SiliconVal: missing reasoning efforts");
  const ladders = efforts.parse(JSON.parse(published));
  for (const [name, l] of Object.entries(ladders)) {
    const gap = [l.base, ...l.ladder].find((k) => l.score[k] == null || l.cost[k] == null || l.time[k] == null);
    if (gap) throw new Error(`SiliconVal: no estimate for ${name} at ${gap}`);
  }
  const entries = data.entries.map((e) => ({ ...e, runs: new Map<number, Run>() }));
  for (const run of data.runs) {
    const [e, t] = run;
    if (!entries[e] || !tasks[t] || entries[e].runs.has(t)) throw new Error("SiliconVal: invalid or duplicate run");
    entries[e].runs.set(t, run);
  }
  const groups = Map.groupBy(entries, (e) => e.group);
  const stray = Object.keys(ladders).find((name) => !groups.has(name));
  if (stray) throw new Error(`SiliconVal: efforts for an unknown model, ${stray}`);
  const version = html.match(/<title>SiliconVal v([\d.]+)<\/title>/i)?.[1];
  const benchmarks: Benchmark[] = [],
    rows: RawRow[] = [];
  for (const { id, label, tier, domain } of views) {
    const set = tasks.filter((t) => (!tier || tier === t.tier) && (!domain || domain === t.domain));
    if (!set.length) throw new Error(`SiliconVal: missing tasks for ${id}`);
    const solve = id === "siliconval-solve";
    benchmarks.push({
      sourceId: ID,
      id,
      name: label ? `SiliconVal: ${label}` : "SiliconVal",
      url: SITE,
      version,
      ...(label ? { variantOf: ID, variantLabel: label } : {}),
      description: solve
        ? "Weighted share of tasks where the model beat the human reference."
        : `Human-adjusted performance on ${set.length} engineering tasks. Zero means human parity.`,
      notice:
        id === ID
          ? "SiliconVal ran each model at one reasoning effort. Scores, costs and times marked est. are the author's estimates for the others. Costs are logged API charges where it has them, else tokens at list price."
          : "Costs are logged API charges where SiliconVal has them, else tokens at list price.",
      category: "coding",
      unit: solve ? "percent" : "score",
      higherIsBetter: true,
      normalization: { kind: "linear", min: solve ? 0 : -100, max: 100 },
      eligibleForDefault: false,
      defaultWeight: 0,
    });
    const { room, stats } = scorer(set);
    for (const [modelLabel, group] of groups) {
      // Average after adjusting each setup separately. Neon and Inkling have multiple harnesses.
      const results = group.map(stats).filter((r) => r != null);
      if (!results.length) continue;
      const solveRate = mean(results.map((r) => r.solve))!;
      const cost = mean(results.map((r) => r.cost));
      const logged = group.every((e) => e.basis === "logged"),
        priced = group.every((e) => e.basis !== "estimated");
      const ladder = ladders[modelLabel];
      // The page labels a model with the ladder's effort. An entry's own field is older and disagrees for Qwen4-Max and Step 5.
      const mode = ladder?.base ?? group[0].effort;
      const effort = mode && (ladder || group.every((e) => e.effort === mode)) ? EFFORT_WORDS[mode] : undefined;
      const row: RawRow = {
        modelLabel,
        benchmarkId: id,
        sourceUrl: SITE,
        labHint: group[0].org,
        ...(effort ? { effort } : { effortUnstated: true }),
        value: solve ? solveRate : mean(results.map((r) => r.adjusted))!,
        durationSec: mean(results.map((r) => r.seconds)),
        ...(priced && cost != null ? { costUsd: cost } : {}),
        details: {
          tasks: set.length,
          scoredTasks: Math.min(...results.map((r) => r.n)),
          solveRate,
          entries: group.map((e) => e.name),
          eci: group.find((e) => e.eci != null)?.eci,
          costBasis: logged ? "logged" : priced ? "priced" : "estimated",
          apiCostPerTaskUsd: cost,
        },
      };
      rows.push(row);
      // Estimates exist for the overall score only: the page's category views repeat the same shift, and solve rate has none.
      if (id !== ID || !ladder) continue;
      const base = toPoints(ladder.score[ladder.base], room);
      for (const level of ladder.ladder) {
        if (level === ladder.base) continue;
        const at = EFFORT_WORDS[level],
          estimate = ladder.score[level];
        if (!at) throw new Error(`SiliconVal: unknown effort ${level}`);
        // As the page does it: the estimate's distance from the model's own rounded score, in task points, added to the unrounded one.
        const costUsd = row.costUsd != null ? (row.costUsd * ladder.cost[level]) / ladder.cost[ladder.base] : undefined;
        const seconds =
          row.durationSec != null ? (row.durationSec * ladder.time[level]) / ladder.time[ladder.base] : undefined;
        rows.push({
          modelLabel,
          benchmarkId: id,
          sourceUrl: SITE,
          labHint: row.labHint,
          effort: at,
          estimated: true,
          note: `score estimated by the author from its runs at ${ladder.base}`,
          value: toScore(toPoints(row.value, room) + toPoints(estimate, room) - base, room),
          ...(costUsd != null ? { costUsd } : {}),
          ...(seconds != null ? { durationSec: seconds } : {}),
        });
      }
    }
  }
  return { benchmarks, rows, raw: { "page.html": html } };
}

const source: Source = {
  id: ID,
  name: "SiliconVal",
  url: SITE,
  async scrape(ctx) {
    return parseSiliconVal(await ctx.fetchText(SITE));
  },
};
export default source;
