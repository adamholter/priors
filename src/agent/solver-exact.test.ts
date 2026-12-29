import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { parseSnapshot } from "../data/load";
import { computeIndex, defaultConfig, type IndexConfig } from "../engine";
import { addable, exactRanking, solveEdit, surrogate } from "./solver";

const drift = vi.hoisted(() => ({ on: false }));
vi.mock("../engine", async (load) => {
  const engine = await load<typeof import("../engine")>();
  return {
    ...engine,
    mixScorer: ((...args) => {
      const score = engine.mixScorer(...args);
      return (config) => {
        const rows = score(config);
        return drift.on ? rows?.map((r, i) => ({ ...r, score: r.score * (1 - i / 1000) })) : rows;
      };
    }) satisfies typeof engine.mixScorer,
  };
});

describe("mix solver's fast scores", () => {
  it("rank mixes and single benchmarks exactly as the full engine", () => {
    // Dated months later, so the default cutoff leaves models out and an agent's null, which lets every model in, does not.
    const snapshot = { ...parseSnapshot(readFileSync("src/engine/fixtures/2026-10-31.json.gz")), date: "2027-03-31" },
      ids = addable(snapshot),
      base = {
        ...defaultConfig(snapshot),
        weights: Object.fromEntries(ids.slice(0, 6).map((id, i) => [id, i + 1])),
        strictness: 25,
        releasedAfter: "",
      };
    const settings: Partial<IndexConfig>[] = [
      {},
      { estimateMissing: false },
      { required: ids.slice(0, 2) },
      { releasedAfter: null as unknown as undefined },
      { scoring: "irt", strictness: 26 },
    ];
    let compared = 0,
      borrowed = 0;
    for (const set of settings) {
      const config = { ...base, ...set },
        before = exactRanking(snapshot, config).rows,
        S = surrogate(snapshot, config);
      for (const goal of [{ moves: [{ model: before[2].modelId, rank: 1 }] }, { exclude: [ids[0]], allowAdd: true }])
        for (const c of solveEdit(snapshot, config, goal, { budgetMs: 1e9 }).candidates) {
          const rows = exactRanking(snapshot, {
            ...config,
            weights: c.weights,
            required: config.required.filter((id) => c.weights[id]),
          }).rows.slice(0, 25);
          expect(c.ranking.map((r) => [r.modelId, r.score])).toEqual(
            rows.map((r) => [r.modelId, Math.round(r.score * 10) / 10]),
          );
          compared++;
        }
      for (const id of ids) {
        const own = new Map<string, number>(),
          col = S.col(id)!;
        for (const x of computeIndex(snapshot, {
          ...config,
          weights: { [id]: 1 },
          required: [],
          strictness: 0,
          estimateMissing: false,
          variants: "all",
        }).ranked)
          if (x.values[0].estimated) borrowed++;
          else own.set(x.variant.id, x.score);
        expect(S.variants.map((v, i) => [v.id, col[i]])).toEqual(S.variants.map((v) => [v.id, own.get(v.id) ?? NaN]));
      }
    }
    expect(compared).toBeGreaterThan(5);
    expect(borrowed).toBeGreaterThan(0); // another effort's score never fills a column
  });
  it("are dropped for the full engine's when the two disagree", () => {
    const snapshot = parseSnapshot(readFileSync("src/engine/fixtures/2026-10-31.json.gz")),
      config = defaultConfig(snapshot),
      goal = { moves: [{ model: exactRanking(snapshot, config).rows[3].modelId, rank: 1 }] },
      solve = (full?: boolean) => solveEdit(snapshot, config, goal, { budgetMs: 1e9, full });
    const right = solve(true),
      error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(solve()).toEqual(right);
    expect(error).not.toHaveBeenCalled();
    drift.on = true;
    try {
      expect(solve()).toEqual(right);
      expect(error).toHaveBeenCalledOnce();
    } finally {
      drift.on = false;
      error.mockRestore();
    }
  });
  it("do not cut a big mix down to a small one unasked", () => {
    const snapshot = parseSnapshot(readFileSync("src/engine/fixtures/2026-10-31.json.gz")),
      ids = addable(snapshot).slice(0, 16),
      config = { ...defaultConfig(snapshot), weights: Object.fromEntries(ids.map((id) => [id, 1])) };
    const count = (maxBenchmarks?: number) =>
      solveEdit(snapshot, config, { exclude: [ids[0]], allowAdd: false, maxBenchmarks }, { budgetMs: 1e9 })
        .candidates[0].metrics.count;
    expect(count()).toBeGreaterThan(12);
    expect(count(12)).toBeLessThanOrEqual(12);
  });
});
