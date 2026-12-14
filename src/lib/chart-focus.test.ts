import { describe, expect, it } from "vitest";
import type { ScatterPoint } from "@/components/chart/scatter-option";
import { focusPoints } from "./chart-focus";

const point = (labId: string, id: string, score: number, x: number, effort = "high"): ScatterPoint => ({
  x, r: { model: { id, labId, name: id }, variant: { id: id + "@" + effort, effort }, score } as ScatterPoint["r"],
});

describe("Pareto chart defaults", () => {
  it("takes frontier models plus one leader per top-three lab, regardless of rank order or brand", () => {
    const top = point("alpha", "a", 90, 3), sibling = point("alpha", "a2", 89, 6);
    const second = point("beta", "b", 88, 9), third = point("gamma", "c", 87, 7);
    const fourth = point("openai", "gpt", 86, 8), cheapest = point("delta", "d", 50, 1);
    const pts = [fourth, third, cheapest, sibling, second, top];
    expect(focusPoints(pts, "lower")).toEqual([third, cheapest, second, top]);
  });

  it("keeps every enabled effort of both frontier models and off-frontier lab leaders", () => {
    const top = point("alpha", "a", 90, 3), second = point("beta", "b", 87, 7);
    const secondLow = point("beta", "b", 45, 5, "low"), third = point("gamma", "c", 83, 8);
    const cheap = point("delta", "d", 50, 1, "low"), dominated = point("delta", "d", 65, 4);
    const excluded = point("delta", "e", 80, 9);
    const pts = [secondLow, excluded, top, cheap, second, third, dominated];
    expect(focusPoints(pts, "lower")).toEqual([secondLow, top, cheap, second, third, dominated]);
  });

  it("keeps both models tied at a frontier coordinate without drawing the line twice", () => {
    const top = point("alpha", "a", 90, 3);
    const tied = point("alpha", "b", 90, 3), worse = point("alpha", "c", 89, 3);
    expect(focusPoints([top, tied, worse], "lower")).toEqual([top, tied]);
  });

  it("respects higher-is-better metrics and breaks a score tie by the better x value", () => {
    const fast = point("a", "fast", 60, 250), slow = point("a", "slow", 60, 50);
    const top = point("b", "top", 80, 300), tiny = point("b", "tiny", 40, 1000);
    expect(focusPoints([slow, top, tiny, fast], "higher")).toEqual([top, tiny, fast]);
    expect(focusPoints([slow, top, tiny, fast], "lower")).toEqual([slow, top]);
  });

  it("keeps explicitly highlighted models and their other efforts without using a lab slot", () => {
    const a = point("a", "a", 90, 1), b = point("b", "b", 88, 4), c = point("c", "c", 80, 6);
    const d = point("d", "d", 70, 8), e = point("d", "d", 30, 2, "low");
    expect(focusPoints([a, b, c, d, e], "lower", ["d@low"])).toEqual([a, b, c, d, e]);
    expect(focusPoints([], "lower")).toEqual([]);
  });
});
