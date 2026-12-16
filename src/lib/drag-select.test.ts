import { describe, expect, it } from "vitest";
import { edgeScroll, nearestRow, rowsBetween } from "./drag-select";

describe("drag select", () => {
  const rows = [0, 1, 2, 3].map((i) => ({ top: i * 30, bottom: i * 30 + 30, left: 0, right: 200 }));
  it("finds the row under the pointer, or the closest when it runs past the list or beside it", () => {
    expect(nearestRow(rows, 50, 45)).toBe(1);
    expect(nearestRow(rows, 50, -80)).toBe(0);
    expect(nearestRow(rows, 900, 100)).toBe(3);
    expect(nearestRow([], 0, 0)).toBe(-1);
  });
  it("tells columns apart in a grid", () => {
    const grid = [0, 100].flatMap((left) => [{ top: 0, bottom: 28, left, right: left + 90 }]);
    expect(nearestRow(grid, 130, 10)).toBe(1);
  });
  it("covers both ends in list order whichever way the drag goes", () => {
    expect(rowsBetween(["a", "b", "c", "d"], 2, 0)).toEqual(["a", "b", "c"]);
    expect(rowsBetween(["a", "b", "c", "d"], 1, 1)).toEqual(["b"]);
  });
  it("scrolls only near an edge, faster further out, up to a limit", () => {
    const box = { top: 100, bottom: 400 };
    expect(edgeScroll(250, box)).toBe(0);
    expect(edgeScroll(395, box)).toBeGreaterThan(0);
    expect(edgeScroll(450, box)).toBeGreaterThan(edgeScroll(395, box));
    expect(edgeScroll(90, box)).toBeLessThan(0);
    expect(edgeScroll(5000, box)).toBe(edgeScroll(9000, box));
  });
});
