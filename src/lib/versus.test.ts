import { describe, expect, it } from "vitest";
import { gapOf } from "./bench-gap";
import { alike, benchWin, edgeOf, winner } from "./versus";
import type { CompareBench } from "./model-view";

const bench = (a: number, b: number, higherIsBetter?: boolean) => ({ a, b, higherIsBetter }) as CompareBench;

describe("two models against each other", () => {
  it("the lower number wins where lower is better, and a tie or a missing number has no winner", () => {
    expect(winner(2, 1, "lower")).toBe("b");
    expect(winner(2, 1, "higher")).toBe("a");
    expect(winner(1, 1, "higher")).toBeNull();
    expect(winner(undefined, 1, "lower")).toBeNull();
    expect(benchWin(bench(3, 9, false))).toBe("a");
    expect(benchWin(bench(3, 9))).toBe("b");
  });
  it("an edge is points for a score, a multiple otherwise, and nothing against zero", () => {
    expect(edgeOf({ id: "score", word: "higher" }, 61.6, 54.9)).toBe("6.7 higher");
    expect(edgeOf({ id: "cost", word: "cheaper" }, 0.1, 0.31)).toBe("3.1x cheaper");
    expect(edgeOf({ id: "speed", word: "faster" }, 105, 100)).toBe("5% faster");
    expect(edgeOf({ id: "cost", word: "cheaper" }, 0, 1)).toBeUndefined();
  });
});

describe("lab colors on the two halves", () => {
  it("two blues are alike, a blue and an orange are not", () => {
    expect(alike("#3B78D8", "#3651B5")).toBe(true);
    expect(alike("#3B78D8", "#C96A4A")).toBe(false);
  });
});

describe("gap to the nearest rival", () => {
  const others = [
    { id: "x", name: "X", value: 50 },
    { id: "y", name: "Y", value: 40 },
  ];
  it("reads ahead or behind, and flips where lower is better", () => {
    expect(gapOf({ unit: "percent", higherIsBetter: true }, 53, others)).toEqual({ sign: "+3.0", text: "over X" });
    expect(gapOf({ unit: "percent", higherIsBetter: true }, 47, others)).toEqual({ sign: "-3.0", text: "behind X" });
    expect(gapOf({ unit: "percent", higherIsBetter: false }, 47, others)).toEqual({ sign: "3.0", text: "under X" });
    expect(gapOf({ unit: "percent", higherIsBetter: true }, 50, others)).toEqual({ sign: "", text: "tied with X" });
    expect(gapOf({ unit: "percent", higherIsBetter: true }, 50, [])).toEqual({ sign: "", text: "only result" });
  });
});
