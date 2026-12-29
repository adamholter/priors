import { describe, expect, it } from "vitest";
import { FINISHED_DAY } from "@/data/finished-day";
import { loadSnapshot } from "@/data/load";
import { computeIndex, type IndexConfig } from "@/engine";
import { aaIndexMix } from "@/onboarding/defaults";
import { featuredMixes } from "./featured-mixes";
import { healFeatured, indexNotes, mixEfforts } from "./mix-efforts";
import { decodeIndex, encodeIndex } from "./url";

describe("effort matching", async () => {
  const snapshot = (await loadSnapshot(FINISHED_DAY))!,
    built = featuredMixes(snapshot).filter((m) => m.strictness === 70);
  const strict = (m: IndexConfig): IndexConfig => ({ ...m, effortMatching: "strict" });
  const perModel = (m: IndexConfig) => {
    const { ranked } = computeIndex(snapshot, { ...m, variants: "all" });
    return ranked.length / new Set(ranked.map((r) => r.model.id)).size;
  };
  it("shows several efforts per model on every hand-built mix", () => {
    expect(built.length).toBeGreaterThan(0);
    for (const m of built) {
      expect(perModel(m), m.name).toBeGreaterThan(1.5);
      expect(perModel(m), m.name).toBeGreaterThan(perModel(strict(m)));
    }
  });
  it("goes back to estimating efforts once a published index becomes a mix, and leaves a chosen setting alone", () => {
    const aa = aaIndexMix(snapshot),
      mixed = { ...aa, weights: { ...aa.weights, simplebench: 20 } };
    expect(aa.effortMatching).toBe("strict");
    expect(mixEfforts(aa, mixed).effortMatching).toBe("calibrated");
    expect(mixEfforts(aa, { ...aa, costBasis: "api" }).effortMatching).toBe("strict");
    expect(mixEfforts(mixed, { ...mixed, weights: { simplebench: 1 } }).effortMatching).toBe("strict");
  });
  it("puts saved copies of the featured mixes right and nothing else", () => {
    const saved = built.map((m) => decodeIndex(encodeIndex(strict(m)), "i0")!),
      mine = { ...saved[0], name: "Mine" },
      looser = { ...saved[0], strictness: 40 };
    expect(healFeatured(saved).map((i) => i.effortMatching)).toEqual(saved.map(() => "calibrated"));
    expect(healFeatured([mine, looser, aaIndexMix(snapshot)]).map((i) => i.effortMatching)).toEqual([
      "strict",
      "strict",
      "strict",
    ]);
  });
  it("tells the chart agent which efforts the index leaves out and what they lack", () => {
    const notes = indexNotes(computeIndex(snapshot, { ...strict(built[0]), variants: "all" }), snapshot.benchmarks);
    expect(notes).toContain("exact efforts only");
    expect(notes).toMatch(/leaves out.*: \S+: \d+%; \S/);
  });
});
