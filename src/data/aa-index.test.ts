import { describe, expect, it } from "vitest";
import { computeIndex, type IndexConfig } from "../engine";
import { findTab } from "../lib/page-layout";
import { currentAAName, onCurrentAA } from "./aa-index";
import type { Snapshot } from "./types";

const bench = (id: string) => ({
  id,
  name: id,
  sourceId: "s",
  url: "",
  description: "",
  unit: "percent",
  higherIsBetter: true,
  category: "coding",
});
const snapshot = {
  version: 1,
  date: "2026-12-24",
  generatedAt: "",
  labs: [],
  series: [],
  sources: [],
  models: ["a", "b"].map((id) => ({
    id,
    name: id,
    labId: "x",
    kind: "llm",
    reasoning: false,
    aliases: [],
    releaseDate: "2026-11-01",
  })),
  variants: ["a", "b"].map((id) => ({ id: `${id}@default`, modelId: id, effort: "default" })),
  benchmarks: ["aa-intelligence-index-v5.0.2", "aa-intelligence-index-v5.1", "aa-intelligence-index-v5.1.1", "swe"].map(
    bench,
  ),
  observations: [
    ["a", 60],
    ["b", 50],
  ].map(([id, value]) => ({
    benchmarkId: "aa-intelligence-index-v5.1.1",
    variantId: `${id}@default`,
    value,
    observedAt: "",
    sourceUrl: "",
  })),
} as unknown as Snapshot;
const index = (name: string, weights: Record<string, number>, extra: Partial<IndexConfig> = {}): IndexConfig =>
  ({
    id: "t",
    name,
    weights,
    required: [],
    cutoff: 50,
    estimateMissing: false,
    variants: "best",
    effortMatching: "strict",
    ...extra,
  }) as IndexConfig;

describe("a ranking on a retired Artificial Analysis version", () => {
  const old = index(
    "Artificial Analysis Index v5.0.1",
    { "aa-intelligence-index-v5.0.1": 100 },
    { required: ["aa-intelligence-index-v5.0.1"] },
  );

  it("still ranks models, on the newest version", () => {
    const r = computeIndex(snapshot, old);
    expect(r.ranked.map((x) => x.model.id)).toEqual(["a", "b"]);
    expect(r.config.weights).toEqual({ "aa-intelligence-index-v5.1.1": 100 });
  });
  it("takes the newest version's name, but keeps a name someone gave it", () => {
    expect(onCurrentAA(snapshot, old)).toMatchObject({
      id: "t",
      name: "Artificial Analysis Index v5.1.1",
      required: ["aa-intelligence-index-v5.1.1"],
    });
    expect(onCurrentAA(snapshot, { ...old, name: "My ranking" }).name).toBe("My ranking");
    expect(currentAAName(snapshot, "Artificial Analysis Index v5.0.1 copy")).toBe(
      "Artificial Analysis Index v5.1.1 copy",
    );
    expect(currentAAName(snapshot, "Artificial Analysis Index v5.0.2")).toBe("Artificial Analysis Index v5.0.2");
  });
  it("moves only the retired part of a mix", () => {
    expect(onCurrentAA(snapshot, index("Mix", { "aa-intelligence-index-v4.3.2": 30, swe: 70 })).weights).toEqual({
      "aa-intelligence-index-v5.1.1": 30,
      swe: 70,
    });
  });
  it("leaves a version that still has scores, and any other missing benchmark, as they were", () => {
    for (const same of [
      index("Artificial Analysis Index v5.1", { "aa-intelligence-index-v5.1": 100 }),
      index("x", { "no-such-benchmark": 100 }),
      index("x", { swe: 100 }),
    ])
      expect(onCurrentAA(snapshot, same)).toBe(same);
  });
  it("opens the renamed tab from an older link", () => {
    expect(
      findTab([index("Coding", {}), index("Artificial Analysis Index v5.1.1", {})], "artificial-analysis-index-v5-0-1")
        ?.name,
    ).toBe("Artificial Analysis Index v5.1.1");
  });
});
