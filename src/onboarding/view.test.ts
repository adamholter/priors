import { describe, expect, it } from "vitest";
import { SWIPE, alongX, dragLean, dragTo, homeOf, keyStep, lineState, liveOrder, nameStep, placedCount, rowHeight, seenOrder, slopePath, testsOf, type ListGeometry } from "./view";

describe("matchup drags", () => {
  it("votes only along the pair: a mostly vertical drag is a scroll", () => {
    expect(alongX(40, 10)).toBe(40);
    expect(alongX(-40, 10)).toBe(-40);
    expect(alongX(20, 60)).toBe(0);
  });
  it("leans past the first few pixels and locks at the threshold", () => {
    expect(dragLean(null)).toEqual({ lean: null, pull: 0 });
    expect(dragLean(6)).toEqual({ lean: null, pull: 0 });
    expect(dragLean(-SWIPE / 2)).toEqual({ lean: "left", pull: .5 });
    expect(dragLean(SWIPE * 3)).toEqual({ lean: "right", pull: 1 });
  });
  it("sets long names smaller, in two steps", () => {
    expect(nameStep("Gemini 4 Hydrogen")).toBeUndefined();
    expect(nameStep("DeepSeek Coder V2 Lite Instruct")).toBe("long");
    expect(nameStep("HyperNova 60B 2605 (High, Based on gpt-oss-120b)")).toBe("longer");
  });
});

describe("lists", () => {
  it("keeps rows in the order first seen, so a moved row keeps its node", () => {
    const first = seenOrder(["a", "b", "c"], ["c", "a", "b"]);
    expect(first.shown).toEqual(["a", "b", "c"]);
    const next = seenOrder(first.seen, ["d", "c", "a"]);
    expect(next.shown).toEqual(["a", "c", "d"]);
    expect(seenOrder(next.seen, ["a", "b"]).shown).toEqual(["a", "b"]);
  });
  it("gives every row the height of the tallest name, never less than usual", () => {
    expect(rowHeight([16, 18], 54, 16)).toBe(54);
    expect(rowHeight([16, 55.2], 54, 16)).toBe(72);
    expect(rowHeight([], 44, 6)).toBe(44);
  });
  const two: ListGeometry = { cols: 2, row: 54, gap: 20, width: 1000 };
  it("places a two-column list down the first column, then the second", () => {
    expect(homeOf(0, 16, two)).toEqual({ x: 0, y: 0 });
    expect(homeOf(7, 16, two)).toEqual({ x: 0, y: 378 });
    expect(homeOf(9, 16, two)).toEqual({ x: 510, y: 54 });
  });
  it("drops a dragged row into the nearest place and keeps it on the list", () => {
    expect(dragTo(0, 0, 16, two).index).toBe(0);
    expect(dragTo(500, 60, 16, two).index).toBe(9);
    expect(dragTo(-300, -300, 16, two)).toEqual({ x: 0, y: -8, index: 0 });
    expect(dragTo(5000, 5000, 15, two)).toMatchObject({ x: 510, index: 14 });
    expect(dragTo(0, 200, 5, { cols: 1, row: 54, gap: 0, width: 300 }).index).toBe(4);
  });
  it("moves a place with up and down, a column with left and right only when there are two", () => {
    expect([keyStep("ArrowUp", 16, 1), keyStep("ArrowDown", 16, 1), keyStep("ArrowLeft", 16, 1)]).toEqual([-1, 1, 0]);
    expect([keyStep("ArrowLeft", 15, 2), keyStep("ArrowRight", 15, 2), keyStep("Enter", 15, 2)]).toEqual([-8, 8, 0]);
  });
});

describe("the search view", () => {
  const ranking = [{ modelId: "c" }, { modelId: "x" }, { modelId: "a" }] as never;
  it("orders the lineup as the mix ranks it, unscored models last", () => {
    expect(liveOrder(["a", "b", "c"], undefined)).toEqual(["a", "b", "c"]);
    expect(liveOrder(["a", "b", "c"], ranking)).toEqual(["c", "a", "b"]);
  });
  it("counts the models sitting where they were put, and nothing before a ranking", () => {
    expect(placedCount(null, ["a", "b"])).toBe(0);
    expect(placedCount({ ranking }, ["c", "b", "a"])).toBe(1);
    expect(placedCount({ ranking }, ["c", "a", "b"])).toBe(3);
  });
  it("draws a line as idle, level or out", () => {
    expect([lineState(false, 0, 0), lineState(true, 2, 2), lineState(true, 2, 5)]).toEqual(["idle", "matched", "off"]);
    expect(slopePath(18, 54)).toBe("M0 18 C 45 18, 55 54, 100 54");
  });
  it("lights the tests in the mix by weight and rings the one being tried", () => {
    const tests = [{ id: "one", name: "One" }, { id: "two", name: "Two" }, { id: "three", name: "Three" }];
    const out = testsOf({ weights: { one: 60, two: 30 }, log: "Refining three" } as never, tests);
    expect(out.map((t) => [t.lit, Math.round(t.level * 100), t.trying])).toEqual([[true, 100, false], [true, 50, false], [false, 0, true]]);
    expect(testsOf(null, tests).every((t) => !t.lit && !t.trying)).toBe(true);
  });
});
