import { describe, expect, it } from "vitest";
import type { RankedVariant } from "@/engine";
import type { FormulaInputs } from "./metrics";
import { ACROSS, DEPTH, UP, axisTicks, bestWithin, buildField, dominatorOf, makeScale, measureOf, metaFor, plotRows, rankOn } from "./three-d";

const row = (model: string, effort: string, score: number): RankedVariant => ({ variant: { id: `${model}@${effort}`, modelId: model, effort } as never, model: { id: model, name: model, labId: "x" } as never, score, coverage: 1, measuredShare: 1, values: [], onFrontier: false, rank: 0 });
const rows = [row("a", "low", 50), row("a", "high", 60), row("b", "high", 55), row("c", "high", 40), row("d", "high", 70)];
const data: Record<string, { score: number; cost?: number; time?: number }> = {
  "a@low": { score: 50, cost: 0.1, time: 10 }, "a@high": { score: 60, cost: 1, time: 100 }, "b@high": { score: 55, cost: 0.5, time: 20 },
  "c@high": { score: 40, cost: 0.2, time: 50 }, "d@high": { score: 70, cost: 2 },
};
const inputs: FormulaInputs = { get: () => ({ variables: [], of: (r) => data[r.variant.id] as never }) };
const measures = [measureOf("cost", "Cost per task ($)"), measureOf("score", "Score"), measureOf("time", "Time per task (s)")] as const;
const field = (all = true) => buildField(rows, inputs, [...measures], all, () => "red", (l) => l);

describe("plotRows", () => {
  it("keeps one point per model, its best-scoring row, skipping rows missing a measure", () => {
    const kept = plotRows(rows, inputs, ["time", "score", "cost"]);
    expect(kept.map((p) => p.r.model.id).sort()).toEqual(["a", "b", "c"]);
    expect(kept.find((p) => p.r.model.id === "a")!.r.variant.effort).toBe("high");
  });
  it("can keep every effort", () => expect(plotRows(rows, inputs, ["time", "score", "cost"], true)).toHaveLength(4));
});

describe("buildField", () => {
  it("puts the better end of every axis higher, whichever way it runs", () => {
    const f = field(), fast = f.byId.get("a@low")!, slow = f.byId.get("a@high")!;
    expect(fast.good[ACROSS]).toBeGreaterThan(slow.good[ACROSS]);
    expect(slow.good[UP]).toBeGreaterThan(fast.good[UP]);
    expect(fast.good[DEPTH]).toBeGreaterThan(slow.good[DEPTH]);
    for (const p of f.points) for (const g of p.good) { expect(g).toBeGreaterThan(0); expect(g).toBeLessThan(1); }
  });
  it("marks the frontier, names who beats the rest, and the zone better than the median on all three", () => {
    const f = field();
    expect(Object.fromEntries(f.points.map((p) => [p.id, p.frontier]))).toEqual({ "a@low": true, "a@high": true, "b@high": true, "c@high": false });
    expect(dominatorOf(f, f.byId.get("c@high")!)?.id).toBeDefined();
    for (const p of f.points) expect(p.inZone).toBe(p.good.every((g, i) => g >= f.median[i] - 1e-9));
    expect(rankOn(f, f.byId.get("a@high")!, UP)).toBe(1);
  });
  it("reads time on a linear axis and cost on a log one", () => {
    const f = field();
    expect(f.scales[DEPTH].log).toBe(false);
    expect(f.scales[ACROSS].log).toBe(true);
    expect(f.scales[ACROSS].value(f.scales[ACROSS].good(0.5))).toBeCloseTo(0.5);
  });
  it("finds the best model inside a budget on the two floor measures", () => {
    const f = field(), cheap = f.byId.get("a@low")!;
    expect(bestWithin(f, 1 - cheap.good[ACROSS], 1 - cheap.good[DEPTH])?.id).toBe("a@low");
    expect(bestWithin(f, 1, 1)?.id).toBe("a@high");
    expect(bestWithin(f, 0, 0)).toBeUndefined();
  });
  it("keeps a plain axis at or above zero", () => expect(makeScale(measureOf("age", "Age"), [1, 400], 0.5, 0.5).value(0)).toBeGreaterThanOrEqual(0));
});

describe("axisTicks", () => {
  const axis = (name: string, min: number, max: number) => ({ name, min, max, meta: metaFor(name) });
  it("puts round values inside a linear axis, placed from the worse end", () => {
    const ticks = axisTicks(axis("score", 27.8, 64.6));
    expect(ticks.map((t) => t.value)).toEqual([30, 40, 50, 60]);
    expect(ticks[0].u).toBeCloseTo((30 - 27.8) / (64.6 - 27.8));
  });
  it("runs a lower-is-better log axis from its largest value", () => {
    const ticks = axisTicks(axis("cost", 0.002, 1));
    expect(ticks.map((t) => t.value)).toEqual([0.003, 0.01, 0.03, 0.1, 0.3, 1]);
    expect(ticks.at(-1)!.u).toBeCloseTo(0);
    expect(ticks[0].u).toBeGreaterThan(ticks[1].u);
  });
  it("marks a narrow time axis in whole minutes", () => {
    expect(axisTicks(axis("time", 190, 1080)).map((t) => t.label)).toEqual(["5 min", "10 min", "15 min"]);
  });
  it("stops on a range too small to step through", () => {
    expect(axisTicks(axis("score", 1, 1 + Number.EPSILON))).toEqual([]);
    expect(axisTicks(axis("score", 50, 50 + 7.105427357601002e-15))).toEqual([]);
  });
  it("has nothing to mark on an axis with one value", () => { expect(axisTicks(axis("score", 5, 5))).toEqual([]); });
});

