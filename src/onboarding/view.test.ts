import { describe, expect, it } from "vitest";
import { SWIPE, alongX, dragLean, dragTo, keyStep, liveOrder, placedCount, seenOrder, type ListGeometry } from "./view";

describe("matchup drags", () => {
  it("votes only along the pair: a mostly vertical drag is a scroll", () => {
    expect(alongX(40, 10)).toBe(40);
    expect(alongX(-40, 10)).toBe(-40);
    expect(alongX(20, 60)).toBe(0);
  });
  it("leans past the first few pixels and locks at the threshold", () => {
    expect(dragLean(null)).toEqual({ lean: null, pull: 0 });
    expect(dragLean(6)).toEqual({ lean: null, pull: 0 });
    expect(dragLean(-SWIPE / 2)).toEqual({ lean: "left", pull: 0.5 });
    expect(dragLean(SWIPE * 3)).toEqual({ lean: "right", pull: 1 });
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
  const two: ListGeometry = { cols: 2, row: 54, gap: 20, width: 1000 };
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
});
