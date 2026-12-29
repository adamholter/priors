import { describe, expect, it } from "vitest";
import type { RankedVariant } from "@/engine";
import type { FormulaInputs } from "./metrics";
import {
  ACROSS,
  DEPTH,
  UP,
  axisTicks,
  bestWithin,
  buildField,
  dominatorOf,
  measureOf,
  metaFor,
  plotRows,
  rankOn,
} from "./three-d";

const row = (model: string, effort: string, score: number): RankedVariant => ({
  variant: { id: `${model}@${effort}`, modelId: model, effort } as never,
  model: { id: model, name: model, labId: "x" } as never,
  score,
  coverage: 1,
  measuredShare: 1,
  values: [],
  onFrontier: false,
  rank: 0,
});
const rows = [
  row("a", "low", 50),
  row("a", "high", 60),
  row("b", "high", 55),
  row("c", "high", 40),
  row("d", "high", 70),
];
const data: Record<string, { score: number; cost?: number; time?: number }> = {
  "a@low": { score: 50, cost: 0.1, time: 10 },
  "a@high": { score: 60, cost: 1, time: 100 },
  "b@high": { score: 55, cost: 0.5, time: 20 },
  "c@high": { score: 40, cost: 0.2, time: 50 },
  "d@high": { score: 70, cost: 2 },
};
const inputs: FormulaInputs = { get: () => ({ variables: [], of: (r) => data[r.variant.id] as never }) };
const measures = [
  measureOf("cost", "Cost per task ($)"),
  measureOf("score", "Score"),
  measureOf("time", "Time per task (s)"),
] as const;
const field = (all = true) =>
  buildField(
    rows,
    inputs,
    [...measures],
    all,
    () => "red",
    (l) => l,
  );

describe("plotRows", () => {
  it("keeps one point per model, its best-scoring row, skipping rows missing a measure", () => {
    const kept = plotRows(rows, inputs, ["time", "score", "cost"]);
    expect(kept.map((p) => p.r.model.id).sort()).toEqual(["a", "b", "c"]);
    expect(kept.find((p) => p.r.model.id === "a")!.r.variant.effort).toBe("high");
  });
});

describe("buildField", () => {
  it("puts the better end of every axis higher, whichever way it runs", () => {
    const f = field(),
      fast = f.byId.get("a@low")!,
      slow = f.byId.get("a@high")!;
    expect(fast.good[ACROSS]).toBeGreaterThan(slow.good[ACROSS]);
    expect(slow.good[UP]).toBeGreaterThan(fast.good[UP]);
    expect(fast.good[DEPTH]).toBeGreaterThan(slow.good[DEPTH]);
    for (const p of f.points)
      for (const g of p.good) {
        expect(g).toBeGreaterThan(0);
        expect(g).toBeLessThan(1);
      }
  });
  it("marks the frontier, names who beats the rest, and the zone better than the median on all three", () => {
    const f = field();
    expect(Object.fromEntries(f.points.map((p) => [p.id, p.frontier]))).toEqual({
      "a@low": true,
      "a@high": true,
      "b@high": true,
      "c@high": false,
    });
    expect(dominatorOf(f, f.byId.get("c@high")!)?.id).toBeDefined();
    for (const p of f.points) expect(p.inZone).toBe(p.good.every((g, i) => g >= f.median[i] - 1e-9));
    expect(rankOn(f, f.byId.get("a@high")!, UP)).toBe(1);
  });
  it("finds the best model inside a budget on the two floor measures", () => {
    const f = field(),
      cheap = f.byId.get("a@low")!;
    expect(bestWithin(f, 1 - cheap.good[ACROSS], 1 - cheap.good[DEPTH])?.id).toBe("a@low");
    expect(bestWithin(f, 1, 1)?.id).toBe("a@high");
    expect(bestWithin(f, 0, 0)).toBeUndefined();
  });
});

describe("axisTicks", () => {
  const axis = (name: string, min: number, max: number) => ({ name, min, max, meta: metaFor(name) });
  it("stops on a range too small to step through", () => {
    expect(axisTicks(axis("score", 1, 1 + Number.EPSILON))).toEqual([]);
    expect(axisTicks(axis("score", 50, 50 + 7.105427357601002e-15))).toEqual([]);
  });
});
