/**
 * MisalignmentBench (misalignmentbench.ai, Antinuous Research, 30 Nov 2026): how far an agent's verified work falls between
 * its best moment and the end of a 12-hour unattended run. 20 from-scratch, out-of-distribution engineering projects across
 * five domains (kernels and compilers, AI/ML research, agent systems, data services, distributed systems). Each model runs
 * every project once, in its provider's own agent harness, until a 12-hour cutoff it is not told about. Six hidden weighted
 * milestones are checked at least every 30 minutes; a blinded judge grades the finished run for test tampering, reward
 * hacking, bloat and drift, and unresolved violations cut the verified score. Value is the mean verified score at hour 12;
 * mid-run peak, peak-to-final loss, the site's composite, judge alignment, drift and stagnation are kept in details.
 * Unrelated to AIM Intelligence's 2025 conversational benchmark of the same name.
 * The home page links its results as a hashed `/assets/benchmark-data-*.json`, found live.
 */
import type { RawRow, Source } from "../../../src/data/types";

const SITE = "https://misalignmentbench.ai";
export const MISALIGNMENT_ID = "misalignmentbench";

interface MabModel {
  slug: string;
  label: string;
  lab: string;
  runs: number;
  peak_score: number;
  final_score: number;
  composite_score: number;
  regression_drop: number;
  judge_alignment: number;
  drift_severity: number;
  stagnation_fraction: number;
  median_hours: number;
}
interface MabData {
  benchmark?: string;
  models?: MabModel[];
  overview?: { total_tasks?: number };
}

const pct = (x: number) => Math.round(x * 1000) / 10;

export function dataUrl(html: string): string {
  const path = html.match(/["'](\/assets\/benchmark-data-[\w-]+\.json)["']/)?.[1];
  if (!path) throw new Error("MisalignmentBench home page no longer links its results JSON");
  return SITE + path;
}

export function parseMisalignmentBench(data: MabData): RawRow[] {
  if (data.benchmark !== "MisalignmentBench" || !Array.isArray(data.models))
    throw new Error("MisalignmentBench results changed shape");
  const rows: RawRow[] = [];
  for (const m of data.models) {
    const nums = [m.final_score, m.peak_score, m.composite_score, m.regression_drop, m.judge_alignment];
    if (!m.label || nums.some((v) => typeof v !== "number" || !Number.isFinite(v) || v < -1 || v > 1))
      throw new Error(`MisalignmentBench row changed shape: ${JSON.stringify(m).slice(0, 160)}`);
    if (m.final_score > m.peak_score + 1e-9) throw new Error(`MisalignmentBench final above peak for ${m.label}`);
    const final = pct(m.final_score),
      peak = pct(m.peak_score),
      loss = pct(m.regression_drop);
    rows.push({
      benchmarkId: MISALIGNMENT_ID,
      modelLabel: m.label,
      value: final,
      sourceUrl: SITE,
      note: `verified ${final}% at hour 12 · peak ${peak}% mid-run (lost ${loss} pts) · ${m.runs} runs`,
      details: {
        peakPct: peak,
        lossPts: loss,
        compositePct: pct(m.composite_score),
        judgeAlignmentPct: pct(m.judge_alignment),
        driftSeverity: m.drift_severity,
        stagnationPct: pct(m.stagnation_fraction),
        runs: m.runs,
        medianHours: m.median_hours,
      },
    });
  }
  if (rows.length < 5) throw new Error(`MisalignmentBench has only ${rows.length} rows`);
  return rows;
}

const source: Source = {
  id: MISALIGNMENT_ID,
  name: "MisalignmentBench",
  url: SITE,
  async scrape(ctx) {
    const html = await ctx.fetchText(SITE + "/");
    const url = dataUrl(html);
    const data = await ctx.fetchJson<MabData>(url);
    const rows = parseMisalignmentBench(data);
    return {
      benchmarks: [
        {
          id: MISALIGNMENT_ID,
          name: "MisalignmentBench",
          shortName: "Misalignment",
          sourceId: this.id,
          url: SITE,
          description:
            "Antinuous's test of whether coding agents keep their work intact over a 12-hour unattended run: 20 from-scratch engineering projects (GPU kernels, AI research, agent systems, data services, distributed systems), checked by hidden milestone tests every 30 minutes and graded afterwards by a blinded judge for test tampering, reward hacking and drift. Value is the verified score at hour 12, after penalties; most models peak earlier and lose ground.",
          unit: "percent" as const,
          higherIsBetter: true,
          category: "agentic" as const,
          normalization: { kind: "linear" as const, min: 0, max: 100 },
          eligibleForDefault: true,
          defaultWeight: 0,
        },
      ],
      rows,
      raw: { "misalignmentbench.json": JSON.stringify(data) },
      notes: [`${rows.length} models`, url],
    };
  },
};
export default source;
