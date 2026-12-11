import { describe, expect, it } from "vitest";
import { filterEfforts, rankingRows } from "./index";
import type { IndexConfig } from "./index";
import { modelLine, outclassedModelIds, supersededModelIds } from "./superseded";
import type { RankedVariant } from "./index";

const row = (name: string, score: number, costUsd: number | undefined, onFrontier = false, labId = "lab", releaseDate?: string, effort = "high"): RankedVariant =>
  ({ model: { id: `${labId}-${name}`, name, labId, releaseDate }, variant: { id: `${name}@${effort}`, effort }, score, costUsd, onFrontier }) as unknown as RankedVariant;
const id = (name: string, labId = "lab") => `${labId}-${name}`;

describe("modelLine", () => {
  it("shares a line across versions of the same name", () => {
    expect(modelLine("o", "GPT-6.1 Sol")?.key).toBe(modelLine("o", "GPT-6 Sol")?.key);
    expect(modelLine("o", "GPT-6 Sol")?.key).not.toBe(modelLine("o", "GPT-6 Luna")?.key);
    expect(modelLine("o", "GPT-6.1 Sol")!.version).toBeGreaterThan(modelLine("o", "GPT-6 Sol")!.version);
  });
  it("does not read sizes or dated builds as versions", () => {
    expect(modelLine("m", "Llama 3 70b")?.key).toBe("m|llama # 70b");
    expect(modelLine("m", "Codestral 2508")).toBeUndefined();
  });
});

describe("supersededModelIds", () => {
  it("drops an older version that is off the frontier", () => {
    const ranked = [row("GPT-6.1 Sol", 60, 1, true), row("GPT-6 Sol", 55, 2, false)];
    expect([...supersededModelIds(ranked)]).toEqual([id("GPT-6 Sol")]);
  });
  it("keeps an older model when its variant is on the frontier at any effort", () => {
    const ranked = [row("GPT-6.1 Sol", 60, 2, true), row("GPT-6 Sol", 40, 3, false, "lab", undefined, "low"), row("GPT-6 Sol", 52, 0.5, true, "lab", undefined, "max")];
    expect(supersededModelIds(ranked).size).toBe(0);
  });
  it("judges a model with no measured cost by score alone: it goes only when a newer version scores at least as well", () => {
    expect([...supersededModelIds([row("GPT-6.1 Sol", 60, 1, true), row("GPT-6 Sol", 55, undefined)])]).toEqual([id("GPT-6 Sol")]);
    expect([...supersededModelIds([row("GPT-6.1 Sol", 60, undefined), row("GPT-6 Sol", 55, undefined)])]).toEqual([id("GPT-6 Sol")]);
    expect(supersededModelIds([row("GPT-6.1 Sol", 50, 1, true), row("GPT-6 Sol", 55, undefined)]).size).toBe(0);
  });
  it("leaves different lines and labs alone", () => {
    const ranked = [row("GPT-6.1 Sol", 60, 1, true), row("GPT-6 Luna", 30, 2), row("GPT-6 Sol", 30, 2, false, "other")];
    expect(supersededModelIds(ranked).size).toBe(0);
  });
  it("needs the newer version to be no older by release date", () => {
    const ranked = [row("Opus 99", 60, 1, true, "lab", "2024-01-01"), row("Opus 5", 55, 2, false, "lab", "2026-05-01")];
    expect(supersededModelIds(ranked).size).toBe(0);
  });
  it("never drops a kept (highlighted) model", () => {
    const ranked = [row("GPT-6.1 Sol", 60, 1, true), row("GPT-6 Sol", 55, 2)];
    expect(supersededModelIds(ranked, [id("GPT-6 Sol")]).size).toBe(0);
  });
});

describe("filterEfforts", () => {
  const rows = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "persistent", "default"].map((e) => row("M", 1, 1, false, "l", undefined, e));
  const efforts = (list: RankedVariant[]) => list.map((r) => r.variant.effort);
  it("leaves out none by default and always keeps default", () => {
    expect(efforts(filterEfforts(rows))).toEqual(["minimal", "low", "medium", "high", "xhigh", "max", "persistent", "default"]);
  });
  it("shows exactly the chosen efforts, minimal following low", () => {
    expect(efforts(filterEfforts(rows, ["none", "low"]))).toEqual(["none", "minimal", "low", "default"]);
    expect(efforts(filterEfforts(rows, []))).toEqual(["default"]);
  });
});

describe("outclassedModelIds", () => {
  const none = () => undefined;
  it("keeps the frontier and models beaten by one, and drops a model two others beat on score and cost", () => {
    const ranked = [row("Top", 90, 10), row("Cheap", 70, 1), row("Mid", 80, 5), row("Behind", 75, 6), row("Worse", 60, 20)];
    // Behind: Mid alone beats it (Top costs more). Worse: all three of the others beat it.
    expect([...outclassedModelIds(ranked, none)]).toEqual([id("Worse")]);
  });
  it("counts models, not efforts, and a model stays when any effort is near the frontier", () => {
    const ranked = [row("A", 80, 2, false, "lab", undefined, "high"), row("A", 82, 3, false, "lab", undefined, "max"), row("B", 70, 4, false, "lab", undefined, "low"), row("B", 90, 1, false, "lab", undefined, "max")];
    expect(outclassedModelIds(ranked, none).size).toBe(0);
  });
  it("judges a model the index cannot price by the fallback cost, among the models that has it, and drops one with neither", () => {
    const aa: Record<string, number> = { "Top@high": 10, "Cheap@high": 1, "Mid@high": 5, "Unpriced@high": 8 };
    const fallback = (r: RankedVariant) => aa[r.variant.id];
    const ranked = [row("Top", 90, 10), row("Cheap", 70, 1), row("Mid", 80, undefined), row("Unpriced", 60, undefined), row("Unknown", 99, undefined)];
    expect([...outclassedModelIds(ranked, fallback)].sort()).toEqual([id("Unknown"), id("Unpriced")]);
    expect([...outclassedModelIds(ranked, fallback, [id("Unknown")])]).toEqual([id("Unpriced")]);
  });
});

describe("the default view on the real snapshot", () => {
  it("leaves out superseded versions only for an uncurated page view, and never changes scores", async () => {
    const { loadSnapshot } = await import("../data/load");
    const { computeIndex, defaultConfig, PAGE_VIEW } = await import("./index");
    const snapshot = (await loadSnapshot())!;
    const config = { ...defaultConfig(snapshot), variants: "all" as const };
    const everything = computeIndex(snapshot, config);
    const page = computeIndex(snapshot, config, PAGE_VIEW);
    expect(everything.autoHidden).toEqual([]);
    expect(page.autoHidden.length).toBeGreaterThan(0);
    const shown = new Set(page.ranked.map((r) => r.model.id));
    for (const id of page.autoHidden) expect(shown.has(id)).toBe(false);
    expect(page.ranked.length).toBeLessThan(everything.ranked.length);
    const score = new Map(everything.ranked.map((r) => [r.variant.id, r.score]));
    for (const r of page.ranked) expect(r.score).toBe(score.get(r.variant.id));
    expect(page.ranked.map((r) => r.rank)).toEqual(page.ranked.map((_, i) => i + 1));
    // Every older version that stays is on the frontier, has no newer sibling, or (with no measured cost) outscores every newer one.
    const curated = computeIndex(snapshot, { ...config, excludeModels: [] }, PAGE_VIEW);
    expect(curated.ranked.length).toBe(everything.ranked.length);
    expect(curated.autoHidden).toEqual([]);
  });
});

describe("rankingRows", () => {
  const rows = [row("A", 90, 1, false, "l", undefined, "high"), row("A", 80, 1, false, "l", undefined, "low"), row("B", 70, 1, false, "l", undefined, "none"), row("B", 60, 1, false, "l", undefined, "default")];
  const config = (extra: Partial<IndexConfig>) => ({ id: "x", name: "x", weights: {}, required: [], cutoff: 5, estimateMissing: true, variants: "all", ...extra }) as IndexConfig;
  it("shows each model's best effort, none included, until efforts are chosen", () => {
    expect(rankingRows(rows, config({})).map((r) => r.variant.id)).toEqual(["A@high", "B@none"]);
  });
  it("limits the list to the chosen efforts, then picks the best of what is left", () => {
    expect(rankingRows(rows, config({ rankingEfforts: ["low"] })).map((r) => r.variant.id)).toEqual(["A@low", "B@default"]);
    expect(rankingRows(rows, config({ rankingEfforts: ["low"], rankingVariants: "all" })).map((r) => r.variant.id)).toEqual(["A@low", "B@default"]);
  });
});
