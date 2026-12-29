import { describe, expect, it } from "vitest";
import { SI_ID } from "../../src/data/singularity";
import type { Benchmark, Effort, ScoreCurve, Snapshot } from "../../src/data/types";
import { computeIndex } from "../../src/engine";
import { applySIEfforts, fitCapability, MIN_SHARED } from "./si-efforts";

const curves: ScoreCurve[] = Array.from({ length: 8 }, (_, i) => ({
  benchmarkId: `b${i}`,
  slope: 0.1,
  difficulty: 150 + i * 2,
  scaleMax: 100,
  weight: 0.8,
}));
const at = (curve: ScoreCurve, c: number) => 100 / (1 + Math.exp(-curve.slope * (c - curve.difficulty)));
/** One model whose results on the first `boards` benchmarks come from a known capability at each effort. */
function snapshot(
  abilities: Partial<Record<Effort, number>>,
  boards: Partial<Record<Effort, number>> = {},
  published = 170,
): Snapshot {
  const efforts = Object.keys(abilities) as Effort[];
  return {
    version: 1,
    date: "2026-12-16",
    generatedAt: "",
    labs: [],
    series: [],
    sources: [],
    models: [
      { id: "m", name: "M", labId: "lab", kind: "llm", reasoning: true, aliases: [], releaseDate: "2026-12-01" },
    ],
    variants: efforts.map((effort) => ({ id: `m@${effort}`, modelId: "m", effort })),
    benchmarks: [...curves.map((c) => c.benchmarkId), SI_ID].map((id): Benchmark => ({
      id,
      name: id,
      sourceId: id,
      url: "",
      description: "",
      unit: id === SI_ID ? "score" : "percent",
      higherIsBetter: true,
      category: "coding",
      defaultWeight: 0,
      eligibleForDefault: true,
    })),
    observations: [
      ...efforts.flatMap((e) =>
        curves
          .slice(0, boards[e] ?? curves.length)
          .map((c) => ({
            benchmarkId: c.benchmarkId,
            variantId: `m@${e}`,
            value: at(c, abilities[e]!),
            observedAt: "",
            sourceUrl: "",
          })),
      ),
      {
        benchmarkId: SI_ID,
        variantId: `m@${efforts.at(-1)}`,
        value: published,
        ci: [168, 171] as [number, number],
        observedAt: "",
        sourceUrl: "si",
      },
    ],
  };
}

describe("Singularity Index at each effort", () => {
  it("recovers a known capability from SI's curves", () => {
    expect(fitCapability(curves.map((curve) => ({ curve, score: at(curve, 163.21) / 100 })))).toBeCloseTo(163.21, 2);
  });

  it("takes the measured gap off the published score, with a range at least as wide as the published one", () => {
    const s = snapshot({ low: 160, high: 165, max: 168 });
    applySIEfforts(s, curves);
    const rows = new Map(s.estimates!.map((e) => [e.variantId, e]));
    expect(rows.get("m@low")).toMatchObject({
      value: 162,
      pairs: 8,
      estimateKind: "effort-fit",
      sourceVariantId: "m@max",
    });
    expect(rows.get("m@high")!.value).toBe(167);
    expect(rows.has("m@max")).toBe(false);
    for (const e of rows.values()) {
      expect(e.range![0]).toBeLessThanOrEqual(e.value - 2);
      expect(e.range![1]).toBeGreaterThanOrEqual(e.value + 1);
    }
  });

  it("never puts an effort above the published score, even one that beat the top effort", () => {
    const s = snapshot({ high: 169, max: 166 });
    applySIEfforts(s, curves);
    expect(s.estimates).toMatchObject([{ variantId: "m@high", value: 170 }]);
  });

  it("needs enough shared benchmarks, and shows the published score at the effort they were compared with", () => {
    // Only three boards ran max, and no lower effort was run beside it often enough to say what max adds.
    const s = snapshot({ low: 155, medium: 160, high: 165, max: 170 }, { low: MIN_SHARED - 1, max: 3 });
    const { moved } = applySIEfforts(s, curves);
    expect(moved).toEqual(["m@max to high"]);
    expect(s.observations.find((o) => o.benchmarkId === SI_ID)).toMatchObject({ variantId: "m@high", value: 170 });
    expect(s.estimates!.map((e) => e.variantId)).toEqual(["m@medium"]);
  });

  it("does not read an effort Priors assumed as a result at that effort", () => {
    const s = snapshot({ high: 160, max: 165 });
    for (const o of s.observations)
      if (o.variantId === "m@max" && o.benchmarkId !== SI_ID) o.note = "effort unspecified; attributed to max";
    expect(applySIEfforts(s, curves).estimates).toBe(0);
  });

  it("keeps the last estimates when SI could not be read, but not for a score that moved", () => {
    const last = snapshot({ high: 160, max: 165 }),
      same = snapshot({ high: 160, max: 165 }),
      moved = snapshot({ high: 160, max: 165 }, {}, 171);
    applySIEfforts(last, curves);
    expect(applySIEfforts(same, undefined, last).estimates).toBe(1);
    expect(applySIEfforts(moved, undefined, last).estimates).toBe(0);
  });

  it("ranks every estimated effort in SI units, marked as Priors' own", () => {
    const s = snapshot({ low: 160, max: 168 });
    applySIEfforts(s, curves);
    const { ranked } = computeIndex(s, {
      id: "si",
      name: "SI",
      weights: { [SI_ID]: 100 },
      required: [],
      strictness: 50,
      cutoff: 5,
      estimateMissing: false,
      variants: "all",
      effortMatching: "strict",
    });
    expect(ranked.map((r) => [r.variant.id, r.score, r.effortFit?.pairs])).toEqual([
      ["m@max", 170, undefined],
      ["m@low", 162, 8],
    ]);
  });
});
