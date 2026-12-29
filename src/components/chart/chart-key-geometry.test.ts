import { describe, expect, it } from "vitest";
import { emptiestCorner, placeGhostNames, type GhostAt } from "./chart-key-geometry";

const grid = { x: 50, y: 20, width: 600, height: 400 };
describe("chart key corners", () => {
  it("takes the corner with the fewest marks, top left first on a tie", () => {
    expect(emptiestCorner([], grid, 132, 100)).toBe("tl");
    expect(emptiestCorner([{ x: 100, y: 60 }], grid, 132, 100)).toBe("br");
    expect(
      emptiestCorner(
        [
          { x: 100, y: 60 },
          { x: 600, y: 380 },
          { x: 600, y: 60 },
        ],
        grid,
        132,
        100,
      ),
    ).toBe("bl");
  });
});

const ghost = (id: string, x: number, y: number, score: number, name = id): GhostAt => ({ id, name, score, x, y });
describe("ghost names", () => {
  it("leaves a name off when it would cover something, unless it is the only one", () => {
    const wall = [{ x: 0, y: 0, w: 700, h: 460 }];
    expect(placeGhostNames([ghost("a", 300, 200, 50)], wall, grid, 700, 11.5, false).size).toBe(0);
    expect(placeGhostNames([ghost("a", 300, 200, 50)], wall, grid, 700, 11.5, true).size).toBe(1);
  });
  it("names the best score first and keeps names off each other", () => {
    const near = [ghost("lo", 300, 204, 10), ghost("hi", 300, 200, 90)];
    const out = placeGhostNames(near, [], grid, 700, 11.5, false);
    expect(out.get("hi")).toMatchObject({ flip: false });
    // The weaker ghost's name would land on the stronger one's, so it goes to the other side.
    expect(out.get("lo")).toMatchObject({ flip: true });
    // With no other side left (the plot's left edge is a wall) it stays a plain ring.
    const walled = placeGhostNames(near, [{ x: 0, y: 0, w: 305, h: 460 }], grid, 700, 11.5, false);
    expect(walled.has("hi")).toBe(true);
    expect(walled.has("lo")).toBe(false);
  });
});
