/**
 * Workability Bench (workabilitybench.com, v1 released 2026-12-13): how easy a model is to work with, apart from how capable
 * it is. 40 private work scenarios (16 coding and technical, 20 knowledge work, 4 email and writing), each a full session
 * with a simulated person, run once per model in the Pi harness at high effort where the model has that setting. Three
 * judges (GPT-6.1 Sol, Opus 5.5, Gemini 4 Neon) grade each conversation 0 to 10; no judge grades its own company's models.
 * The site's data page links its CSVs: `primary-cross-family.csv` (score and 95% interval, one row per model),
 * `domain-means.csv` (per area) and `effort-per-task.csv` (output tokens and tool calls per scenario). The three areas are
 * variants of the main board. The effort is the label's "(high)"; a label without one states none.
 */
import { parse } from "csv-parse/sync";
import type { Benchmark, RawRow, ScrapeResult, Source } from "../../../src/data/types";

export const WORKABILITY_ID = "workability";
const SITE = "https://workabilitybench.com/";
const DATA = `${SITE}data/`;
const FILES = ["primary-cross-family.csv", "domain-means.csv", "effort-per-task.csv"] as const;
/** Area columns in domain-means.csv, matched to the site's headings by their scenario counts. */
const AREAS = [
  { col: "K", id: "workability-coding", label: "Coding and technical", tasks: 16 },
  { col: "S", id: "workability-knowledge", label: "Knowledge work", tasks: 20 },
  { col: "E", id: "workability-writing", label: "Email and writing", tasks: 4 },
] as const;

type Rec = Record<string, string>;
const num = (v: string | undefined) => (v === undefined || v.trim() === "" ? undefined : Number(v));
const rows = (csv: string) => parse(csv, { columns: true, bom: true, skip_empty_lines: true }) as Rec[];

function label(model: string) {
  const m = model.trim().match(/^(.*?)\s*\((high|xhigh|medium|low|max)\)$/i);
  return m ? { modelLabel: m[1], effort: m[2].toLowerCase() } : { modelLabel: model.trim(), effort: undefined };
}

export function parseWorkability(
  files: Record<(typeof FILES)[number], string>,
): Pick<ScrapeResult, "benchmarks" | "rows" | "notes"> {
  const primary = rows(files["primary-cross-family.csv"]);
  const need = ["model", "config", "status", "mean_0_10", "ci95_low", "ci95_high", "families_scored"];
  const missing = need.filter((c) => !primary.length || !(c in primary[0]));
  if (missing.length) throw new Error(`Workability CSV columns changed: no ${missing.join(", ")}`);
  const byConfig = (csv: string) => new Map(rows(csv).map((r) => [r.config, r]));
  const areas = byConfig(files["domain-means.csv"]),
    effort = byConfig(files["effort-per-task.csv"]);
  // The area columns are matched by count; a reshuffle would put coding scores on writing.
  for (const r of areas.values())
    for (const a of AREAS) {
      if (num(r[`${a.col}_n`]) !== undefined && num(r[`${a.col}_n`])! > a.tasks)
        throw new Error(`Workability areas changed: ${a.col} has ${r[`${a.col}_n`]} scenarios`);
    }
  const out: RawRow[] = [];
  let skipped = 0;
  for (const r of primary) {
    const value = num(r.mean_0_10),
      lo = num(r.ci95_low),
      hi = num(r.ci95_high);
    if (r.status.trim() !== "complete" || value === undefined) {
      skipped++;
      continue;
    }
    if (!(value >= 0 && value <= 10)) throw new Error(`Workability score out of range for ${r.model}: ${r.mean_0_10}`);
    const { modelLabel, effort: eff } = label(r.model);
    const e = effort.get(r.config),
      a = areas.get(r.config);
    const tokens = num(e?.output_tokens_mean),
      tools = num(e?.tool_calls_mean);
    const flagged = num(r.critical_factual_or_authority_share);
    const common = {
      modelLabel,
      sourceUrl: SITE,
      ...(eff ? { effort: eff } : { effortUnstated: true as const }),
      labHint: r.company === "other" ? undefined : r.company,
    };
    const areaScores = Object.fromEntries(
      AREAS.flatMap((x) => {
        const v = num(a?.[`${x.col}_mean`]);
        return v === undefined ? [] : [[x.id.replace("workability-", ""), v]];
      }),
    );
    out.push({
      ...common,
      benchmarkId: WORKABILITY_ID,
      value,
      ...(lo !== undefined && hi !== undefined ? { ci: [lo, hi] as [number, number] } : {}),
      ...(tokens !== undefined ? { outputTokens: tokens } : {}),
      details: {
        scenarios: num(r.families_scored),
        judges: r.judges_used,
        ...areaScores,
        ...(flagged !== undefined ? { flaggedShare: flagged } : {}),
        ...(tools !== undefined ? { toolCallsPerScenario: tools } : {}),
      },
      note: Object.keys(areaScores).length
        ? AREAS.filter((x) => num(a?.[`${x.col}_mean`]) !== undefined)
            .map((x) => `${x.label} ${num(a![`${x.col}_mean`])!.toFixed(2)}`)
            .join(" · ")
        : undefined,
    });
    for (const x of AREAS) {
      const v = num(a?.[`${x.col}_mean`]);
      if (v === undefined) continue;
      if (!(v >= 0 && v <= 10)) throw new Error(`Workability ${x.label} out of range for ${r.model}: ${v}`);
      out.push({ ...common, benchmarkId: x.id, value: v, details: { scenarios: num(a![`${x.col}_n`]) } });
    }
  }
  if (out.filter((r) => r.benchmarkId === WORKABILITY_ID).length < 5)
    throw new Error(`Workability: only ${out.length} scored rows`);
  const common = {
    sourceId: WORKABILITY_ID,
    url: SITE,
    unit: "score" as const,
    higherIsBetter: true,
    category: "behavior" as const,
    normalization: { kind: "linear" as const, min: 0, max: 10 },
    eligibleForDefault: false,
    defaultWeight: 0,
    version: "1",
  };
  const benchmarks: Benchmark[] = [
    {
      ...common,
      id: WORKABILITY_ID,
      name: "Workability Bench",
      shortName: "Workability",
      description:
        "How easy a model is to work with, scored 0 to 10 over 40 private work sessions with a simulated person. Three model judges from other companies grade each conversation.",
    },
    ...AREAS.map((x) => ({
      ...common,
      id: x.id,
      name: `Workability Bench: ${x.label}`,
      variantOf: WORKABILITY_ID,
      variantLabel: x.label,
      description: `Workability Bench's ${x.tasks} ${x.label.toLowerCase()} scenarios, scored 0 to 10.`,
    })),
  ];
  return {
    benchmarks,
    rows: out,
    notes: [`${out.filter((r) => r.benchmarkId === WORKABILITY_ID).length} models, ${skipped} incomplete skipped`],
  };
}

const source: Source = {
  id: WORKABILITY_ID,
  name: "Workability Bench",
  url: SITE,
  async scrape(ctx): Promise<ScrapeResult> {
    const got = Object.fromEntries(
      await Promise.all(FILES.map(async (f) => [f, await ctx.fetchText(`${DATA}${f}`)] as const)),
    ) as Record<(typeof FILES)[number], string>;
    return { ...parseWorkability(got), raw: got };
  },
};
export default source;
