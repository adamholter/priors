import { z } from "zod";
import { SI_ID, SI_NAME } from "../../../src/data/singularity";
import type { RawRow, ScrapeResult, Source } from "../../../src/data/types";

const SITE = "https://singularityindex.xyz/";
const DATA = SITE + "data/index.json";
const model = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  lab: z.string().min(1),
  n: z.number().int().min(5),
  si: z.number(),
  siLo: z.number().nullish(),
  siHi: z.number().nullish(),
});
/** Only the benchmarks SI fits on carry a curve. */
const curve = z.object({
  id: z.string().min(1),
  slope: z.number().positive(),
  eci: z.number(),
  scaleMax: z.number().positive(),
  siWeight: z.number().positive(),
});
const feed = z.object({
  date: z.iso.date(),
  models: z.array(z.object({ ranked: z.boolean() }).passthrough()),
  benchmarks: z.array(z.object({ included: z.boolean().optional() }).passthrough()).default([]),
});

/** The model directory ranks five or more results. The 20-result cutoff applies only to the frontier over time. */
export function parseSingularity(data: unknown): ScrapeResult {
  const { date, models, benchmarks } = feed.parse(data);
  const rows: RawRow[] = [],
    seen = new Set<string>();
  for (const m of models) {
    if (!m.ranked) continue;
    const { id, name, lab, n, si, siLo: lo, siHi: hi } = model.parse(m);
    if (seen.has(id)) throw new Error(`Duplicate SI model: ${id}`);
    seen.add(id);
    if ((lo == null) !== (hi == null) || (lo != null && hi != null && (lo > si || hi < si)))
      throw new Error(`Invalid SI interval: ${id}`);
    rows.push({
      benchmarkId: SI_ID,
      sourceModelId: id,
      modelLabel: name,
      labHint: lab,
      sourceUrl: SITE + "#models",
      value: si,
      ...(lo != null && hi != null ? { ci: [lo, hi] as [number, number] } : {}),
      details: { results: n, ...(lo != null ? { confidence: 0.9 } : {}) },
    });
  }
  if (!rows.length) throw new Error("Singularity Index: no ranked models");
  return {
    benchmarks: [
      {
        id: SI_ID,
        sourceId: SI_ID,
        name: SI_NAME,
        shortName: SI_NAME,
        url: SITE,
        lastUpdated: date,
        description:
          "One capability score per model on the ECI difficulty scale, fitted across benchmarks by @follistatindev.",
        effortBasis: "best-measured",
        unit: "score",
        higherIsBetter: true,
        category: "composite",
        eligibleForDefault: false,
        defaultWeight: 0,
      },
    ],
    rows,
    scoreCurves: benchmarks
      .filter((b) => b.included)
      .map((b) => {
        const c = curve.parse(b);
        return { benchmarkId: c.id, slope: c.slope, difficulty: c.eci, scaleMax: c.scaleMax, weight: c.siWeight };
      }),
    raw: { "index.json": JSON.stringify(data) },
  };
}

const source: Source = {
  id: SI_ID,
  name: SI_NAME,
  url: SITE,
  async scrape(ctx) {
    return parseSingularity(await ctx.fetchJson(DATA));
  },
};
export default source;
