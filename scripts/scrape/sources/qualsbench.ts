/**
 * QualsBench (kaggle.com/benchmarks/quadrillion-ai/qualsbench; Quadrillion Labs, run with Google DeepMind's Kaggle team, task
 * quality checks by Scale AI; launched 3 December 2026): computational research tasks given as a short brief plus data, with web
 * search and compute and no starter code. The agent hands in a runnable model and a verifier scores it on held-out data. Five
 * attempts per task at each model's highest effort. The leaderboard covers the 80 public tasks; their Kaggle dataset
 * (quadrillion-ai/qbench-suite-all-public) also carries the held-out data, labels, graders and reference solutions. Another 80
 * tasks are held back and not on the leaderboard (the launch thread says 118 public and 42 private; the post, the Kaggle page and
 * the dataset say 80 and 80).
 *
 * Data: Kaggle's benchmark API gives each model's Elo with timed-out attempts dropped (the publisher's headline), its Elo with
 * timeouts counted as losses (a view here), and API dollars per finished attempt. The research post adds the median wall-clock time
 * per finished attempt and, for some models, the share of task-matched traces showing two behaviors. The launch thread gives
 * slightly different shares for Opus 5.5, GLM 5.3 and Kimi K3 than the post; the post's are read. The scrape fails if the post's
 * figures can no longer be read, so they are never silently lost.
 */
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";
import { hfeEffort as kaggleEffort } from "./hfe";

export const QUALS_ID = "qualsbench";
export const QUALS_TIMEOUTS_ID = "qualsbench-timeouts-lost";
export const QUALS_URL = "https://www.kaggle.com/benchmarks/quadrillion-ai/qualsbench";
export const QUALS_POST = "https://quadrillion.ai/blog/qualsbench";
const API = "https://www.kaggle.com/api/v1/benchmarks/quadrillion-ai/qualsbench/leaderboard";

const DROPPED = "Public (Timeout-Dropped)",
  LOST = "Public (Timeout-Loss)",
  COST = "Cost";
/** The post's two behavior panels, by their titles, and the detail each fills. */
const BEHAVIORS = [
  ["Writes a dedicated error-analysis script", "wroteOwnAnalysisScript"],
  ["Diagnoses a failure, then tests a targeted fix", "diagnosedThenTestedFix"],
] as const;

interface KaggleNumber {
  value?: number;
  unevenConfidenceInterval?: { plus?: number; minus?: number };
}
export interface KaggleQualsRow {
  modelVersionName?: string;
  modelVersionConfigNameNullable?: string;
  taskResults?: { benchmarkTaskName?: string; result?: { numericResult?: KaggleNumber; evaluationDate?: string } }[];
}

/** The post and Kaggle name a model differently ("Opus 5.5" and "Claude Opus 5.5", "GLM 5.3" and "GLM-5.3"). */
export const qualsKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/^(claude|gemini 4)\s+/, "")
    .replace(/[^a-z0-9.]/g, "");

export interface QualsPost {
  seconds: Map<string, number>;
  behaviors: Map<string, Record<string, number>>;
}

/** The post draws its figures as SVG: the time chart labels each point, and each behavior panel lists a name and a percent per bar. */
export function parseQualsPost(html: string): QualsPost {
  const seconds = new Map<string, number>(),
    behaviors = new Map<string, Record<string, number>>();
  for (const m of html.matchAll(/aria-label="([^":]+): \d+ Elo, (\d+)h (\d+)m per attempt"/g))
    seconds.set(qualsKey(m[1]), Number(m[2]) * 3600 + Number(m[3]) * 60);
  const starts = BEHAVIORS.map(([title]) => html.indexOf(`>${title}</text>`));
  BEHAVIORS.forEach(([title, key], i) => {
    const from = starts[i],
      next = starts[i + 1] ?? html.indexOf("</figure>", from);
    if (from < 0 || next < from) throw new Error(`QualsBench: the post's "${title}" panel is gone`);
    const bars = [
      ...html
        .slice(from, next)
        .matchAll(/class="fig-text"[^>]*>([^<]+)<\/text>[\s\S]*?class="fig-note"[^>]*>([\d.]+)(?:<!-- -->)?%/g),
    ];
    if (bars.length < 5) throw new Error(`QualsBench: only ${bars.length} bars in the post's "${title}" panel`);
    for (const [, name, value] of bars)
      behaviors.set(qualsKey(name), { ...behaviors.get(qualsKey(name)), [key]: Number(value) });
  });
  if (seconds.size < 5) throw new Error(`QualsBench: only ${seconds.size} times in the post`);
  return { seconds, behaviors };
}

export function parseQuals(json: { rows?: KaggleQualsRow[] }, post: QualsPost): { rows: RawRow[]; updated?: string } {
  const rows: RawRow[] = [];
  let updated: string | undefined;
  for (const r of json.rows ?? []) {
    const label = r.modelVersionName?.trim();
    if (!label) continue;
    const task = (name: string) => r.taskResults?.find((t) => t.benchmarkTaskName === name)?.result;
    const cost = task(COST)?.numericResult?.value,
      seconds = post.seconds.get(qualsKey(label)),
      shares = post.behaviors.get(qualsKey(label));
    const effort = kaggleEffort(r.modelVersionConfigNameNullable),
      ran = r.modelVersionConfigNameNullable ? `; run as "${r.modelVersionConfigNameNullable}"` : "";
    for (const [benchmarkId, name, how] of [
      [QUALS_ID, DROPPED, "attempts that ran out of time left out"],
      [QUALS_TIMEOUTS_ID, LOST, "attempts that ran out of time counted as losses"],
    ] as const) {
      const result = task(name),
        n = result?.numericResult,
        v = n?.value;
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      const { plus, minus } = n?.unevenConfidenceInterval ?? {},
        date = result?.evaluationDate?.slice(0, 10);
      if (date && (!updated || date > updated)) updated = date;
      rows.push({
        benchmarkId,
        modelLabel: label,
        ...(effort ? { effort } : {}),
        value: Math.round(v),
        sourceUrl: QUALS_URL,
        ...(typeof plus === "number" && typeof minus === "number"
          ? { ci: [Math.round(v - minus), Math.round(v + plus)] as [number, number] }
          : {}),
        ...(typeof cost === "number" && cost > 0 ? { costUsd: cost } : {}),
        ...(seconds ? { durationSec: seconds } : {}),
        note: `Elo over the 80 public tasks, ${how}; dollars and time are for attempts that finished in time${ran}`,
        ...(benchmarkId === QUALS_ID && shares ? { details: { percentOfTraces: shares } } : {}),
      });
    }
  }
  return { rows, updated };
}

export function qualsBenchmarks(updated?: string): Benchmark[] {
  const shared = {
    sourceId: "qualsbench",
    url: QUALS_URL,
    unit: "elo" as const,
    higherIsBetter: true,
    category: "science" as const,
    categories: ["science" as const, "agentic" as const],
    eligibleForDefault: false,
    defaultWeight: 0,
    ...(updated ? { lastUpdated: updated } : {}),
  };
  return [
    {
      ...shared,
      id: QUALS_ID,
      name: "QualsBench",
      variantLabel: "Timeouts dropped",
      description:
        "Agents get a short research brief and data, with web search and compute but no starter code, and hand in a model that is then scored on held-out data. An Elo over 80 public research tasks in machine learning and the sciences, five attempts each at the model's highest effort, leaving out attempts that ran out of time. From Quadrillion Labs, run with Google DeepMind's Kaggle team.",
      notice:
        "The 80 scored tasks are public, held-out data and graders included. This rating also leaves out attempts that ran out of time; the other view counts them as losses and puts the models in a different order.",
    },
    {
      ...shared,
      id: QUALS_TIMEOUTS_ID,
      name: "QualsBench (timeouts as losses)",
      shortName: "QualsBench, timeouts lost",
      variantOf: QUALS_ID,
      variantLabel: "Timeouts as losses",
      description:
        "QualsBench's Elo over its 80 public research tasks, counting an attempt that ran out of time as a loss. From Quadrillion Labs, run with Google DeepMind's Kaggle team.",
      notice: "The 80 scored tasks are public, held-out data and graders included.",
    },
  ];
}

const source: Source = {
  id: "qualsbench",
  name: "QualsBench",
  url: QUALS_URL,
  // The post is on Vercel, which stamps each deployment's id into the page; it redeploys without new results.
  // Vercel's deploy id, and what two builds behind the address differ in: asset file names (and so their order), the
  // font's class hash and the build id.
  strip: String.raw`dpl_[A-Za-z0-9]{20,}|/_next/static/[\w~./-]+?\.(?:js|css)|__variable_[0-9a-f]{6}|\\*"buildId\\*":\\*"[\w-]+\\*"`,
  async scrape(ctx): Promise<ScrapeResult> {
    const [json, html] = await Promise.all([
      ctx.fetchJson<{ rows?: KaggleQualsRow[] }>(API),
      ctx.fetchText(QUALS_POST),
    ]);
    const { rows, updated } = parseQuals(json, parseQualsPost(html));
    const main = rows.filter((r) => r.benchmarkId === QUALS_ID);
    if (main.length < 5) throw new Error(`QualsBench: ${main.length} rows; Kaggle's API changed?`);
    return {
      benchmarks: qualsBenchmarks(updated),
      rows,
      raw: { "leaderboard.json": JSON.stringify(json), "post.html": html },
      notes: [`${main.length} models; #1 ${main[0]?.modelLabel} ${main[0]?.value}`],
    };
  },
};
export default source;
