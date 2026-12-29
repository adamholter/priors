import { describe, expect, it } from "vitest";
import type { Snapshot } from "../data/types";
import { SI_ID, SI_NAME } from "../data/singularity";
import { indexScoreAxis } from "../components/chart/score-scale";
import { isPristineDefault, restorable } from "../lib/default-index";
import {
  aaIndexMix,
  defaultScoreMix,
  singularityMix,
  DEFAULT_PRIORS_MIX,
  defaultPriorsMix,
  LEGACY_DEFAULTS,
  defaultLineup,
  savedLineup,
  savedMix,
} from "./defaults";
import { encodeIndex } from "../lib/url";
import { computeIndex, PAGE_VIEW, rankingRows } from "../engine";
import { loadSnapshot } from "../data/load";
import { latestAAIndex } from "../data/aa-index";
import { FINISHED_DAY } from "@/data/finished-day";

const benchmarkIds = Object.keys(DEFAULT_PRIORS_MIX.weights);

function snapshot(n: number): Snapshot {
  // Model i scores 90-i on every mix benchmark, so the mix ranks m0, m1, ... in order.
  const models = Array.from({ length: n }, (_, i) => `m${i}`);
  return {
    version: 1,
    date: "2026-09-23",
    generatedAt: "2026-09-23T00:00:00Z",
    labs: [],
    models: models.map((id) => ({ id, name: id, labId: "lab", kind: "llm", reasoning: true, aliases: [] })),
    variants: models.map((id) => ({ id: `${id}@max`, modelId: id, effort: "max" as const })),
    benchmarks: benchmarkIds.map((id) => ({
      id,
      name: id,
      sourceId: "test",
      url: "https://example.com",
      description: "",
      unit: "percent" as const,
      higherIsBetter: true,
      category: "reasoning" as const,
    })),
    observations: models.flatMap((id, i) =>
      benchmarkIds.map((benchmarkId) => ({
        benchmarkId,
        variantId: `${id}@max`,
        value: 90 - i,
        observedAt: "2026-09-23",
        sourceUrl: "https://example.com",
      })),
    ),
    series: [],
    sources: [],
  };
}

describe("default score source", () => {
  it("opens on AA with or without SI, shows SI's published scores, and remembers a visitor who picked SI", () => {
    const s = snapshot(3);
    s.benchmarks.push({ ...s.benchmarks[0], id: SI_ID, name: SI_NAME, unit: "score", category: "composite" });
    const scores = [212.34, 172.08, 155.6];
    s.observations.push(
      ...scores.map((value, i) => ({ ...s.observations[0], variantId: s.variants[i].id, benchmarkId: SI_ID, value })),
    );
    expect(defaultScoreMix(s)).toEqual(aaIndexMix(s));
    const si = singularityMix();
    expect(computeIndex(s, si).ranked.map((r) => r.score)).toEqual(scores);
    expect(indexScoreAxis(si).fit).toBe(true);
    expect(isPristineDefault(si)).toBe(true);
    const mixed = { ...si, weights: { [SI_ID]: 50, [benchmarkIds[0]]: 50 } };
    expect(indexScoreAxis(mixed).fit).toBe(false);
    expect(computeIndex(s, mixed).ranked[0].score).toBeLessThanOrEqual(100);
    expect(restorable([si, aaIndexMix(s), mixed])).toEqual([si, mixed]);
  });
});

describe("aaIndexMix", () => {
  it("shows AA's published score for every model it ranks, to the decimal", async () => {
    const snapshot = (await loadSnapshot(FINISHED_DAY))!,
      mix = aaIndexMix(snapshot),
      latest = latestAAIndex(snapshot)!;
    const published = new Map(
      snapshot.observations.filter((o) => o.benchmarkId === latest.id).map((o) => [o.variantId, o.value]),
    );
    const rows = rankingRows(computeIndex(snapshot, { ...mix, variants: "all" }, PAGE_VIEW).ranked, mix);
    expect(rows.length).toBeGreaterThan(20);
    for (const r of rows) expect(r.score).toBeCloseTo(published.get(r.variant.id)!, 6);
  });
});

describe("defaultLineup", () => {
  it("returns n unique model ids in the mix's rank order", () => {
    const lineup = defaultLineup(snapshot(20));
    expect(lineup).toHaveLength(16);
    expect(new Set(lineup).size).toBe(16);
    expect(lineup).toEqual(Array.from({ length: 16 }, (_, i) => `m${i}`));
  });
  it("adds a new leading model from the saved mix without changing a stored lineup", () => {
    const before = snapshot(20);
    const after = snapshot(20);
    after.models.push({ id: "new-model", name: "new-model", labId: "lab", kind: "llm", reasoning: true, aliases: [] });
    after.variants.push({ id: "new-model@max", modelId: "new-model", effort: "max" });
    after.observations.push(
      ...benchmarkIds.map((benchmarkId) => ({
        benchmarkId,
        variantId: "new-model@max",
        value: 100,
        observedAt: after.date,
        sourceUrl: "https://example.com",
      })),
    );
    const mix = savedMix(encodeURIComponent(encodeIndex(DEFAULT_PRIORS_MIX)), after);
    expect(mix).not.toBeNull();
    expect(defaultLineup(before, 5, mix!)).toEqual(["m0", "m1", "m2", "m3", "m4"]);
    expect(defaultLineup(after, 5, mix!)).toEqual(["new-model", "m0", "m1", "m2", "m3"]);
  });
  it("uses the newest AA composite and never fills the lineup with an unmeasured Pro model", () => {
    const s = snapshot(20);
    s.benchmarks.push({ ...s.benchmarks[0], id: "aa-intelligence-index-v5.10" });
    s.observations.push(
      ...s.models.map((m, i) => ({
        ...s.observations[0],
        benchmarkId: "aa-intelligence-index-v5.10",
        variantId: `${m.id}@max`,
        value: i,
      })),
    );
    s.models.push({ ...s.models[0], id: "gpt-6-pro" });
    s.variants.push({ id: "gpt-6-pro@max", modelId: "gpt-6-pro", effort: "max" });
    expect(defaultPriorsMix(s).weights).toEqual({ "aa-intelligence-index-v5.10": 100 });
    expect(defaultPriorsMix(s).strictness).toBe(50);
    expect(defaultLineup(s)).toEqual(Array.from({ length: 16 }, (_, i) => `m${19 - i}`));
  });
  it("ranks on AA's component evaluations at AA's weights when the composite lists them, every part required", () => {
    const s = snapshot(20);
    const parts = { "aa-frontiercode-2-0": 60, "aa-hle-diamond": 40 };
    s.benchmarks = s.benchmarks.map((b) => ({ ...b, components: parts }));
    s.benchmarks.push(...Object.keys(parts).map((id) => ({ ...s.benchmarks[0], id, components: undefined })));
    s.observations.push(
      ...s.models.flatMap((m, i) =>
        Object.keys(parts).map((benchmarkId) => ({
          ...s.observations[0],
          benchmarkId,
          variantId: `${m.id}@max`,
          value: 50 + i,
        })),
      ),
    );
    s.observations = s.observations.filter((o) => !(o.benchmarkId === "aa-hle-diamond" && o.variantId === "m19@max"));
    const mix = defaultPriorsMix(s);
    expect(mix.weights).toEqual(parts);
    expect(mix.strictness).toBe(100);
    // m19 leads both parts it has but is missing one: AA would not score it, so neither does the preset.
    expect(defaultLineup(s, 3, mix)).toEqual(["m18", "m17", "m16"]);
    // A part missing from the snapshot means the composite, not a partial copy of AA's index.
    s.benchmarks = s.benchmarks.filter((b) => b.id !== "aa-hle-diamond");
    expect(defaultPriorsMix(s).weights).toEqual({ [benchmarkIds[0]]: 100 });
  });
  it("respects a saved coverage floor and counts each model once even with all efforts", () => {
    const s = snapshot(20);
    s.benchmarks.push({ ...s.benchmarks[0], id: "second" });
    s.variants.push({ id: "m0@low", modelId: "m0", effort: "low" });
    s.observations.push({ ...s.observations[0], variantId: "m0@low", value: 99 });
    const mix = {
      ...DEFAULT_PRIORS_MIX,
      weights: { [benchmarkIds[0]]: 49, second: 51 },
      rankingVariants: "all" as const,
      strictness: 50,
    };
    expect(defaultLineup(s, 16, mix)).toEqual([]);
    const loose = defaultLineup(s, 16, { ...mix, strictness: 0 });
    expect(loose).toHaveLength(16);
    expect(new Set(loose).size).toBe(16);
  });
});

describe("savedLineup", () => {
  const known = new Set(["a", "b", "c", ...LEGACY_DEFAULTS[0]]);
  const isKnown = (id: string) => known.has(id);

  it("ignores a legacy bare array equal to an earlier default", () => {
    for (const legacy of LEGACY_DEFAULTS) expect(savedLineup(JSON.stringify(legacy), isKnown)).toBeNull();
  });

  it("restores a user-edited legacy array", () => {
    expect(savedLineup(JSON.stringify(["c", "a", "b"]), isKnown)).toEqual(["c", "a", "b"]);
  });

  it("drops unknown ids and needs at least two survivors", () => {
    expect(savedLineup(JSON.stringify({ v: 2, lineup: ["a", "ghost", "b"] }), isKnown)).toEqual(["a", "b"]);
    expect(savedLineup(JSON.stringify({ v: 2, lineup: ["a", "ghost"] }), isKnown)).toBeNull();
    expect(savedLineup("not json", isKnown)).toBeNull();
    expect(savedLineup(null, isKnown)).toBeNull();
  });
});
