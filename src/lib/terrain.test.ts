import { describe, expect, it } from "vitest";
import type { Datum } from "./three-d";
import { HIGH, MAP, buildTerrain, cellAt, floorOf, lens, project, rayHit, worldX, worldZ } from "./terrain";

/** `good` is across, up, depth, 1 the better end. */
const model = (id: string, good: [number, number, number], frontier = true) => ({ id, modelId: id, good, frontier, gap: 1, color: "red" }) as unknown as Datum;
// A cheap weak model, a dearer better one, and one beaten by it.
const points = [model("cheap", [0.8, 0.4, 0.8]), model("best", [0.2, 0.9, 0.2]), model("beaten", [0.1, 0.3, 0.1], false)];

describe("buildTerrain", () => {
  const t = buildTerrain(points);
  it("gives every budget the best score that fits inside it", () => {
    const at = (bx: number, bz: number) => cellAt(t, bx, bz)?.owner.id;
    expect(at(0.1, 0.1)).toBeUndefined();
    expect(at(0.5, 0.5)).toBe("cheap");
    expect(at(0.9, 0.9)).toBe("best");
    // Enough on one measure but not the other still gets the cheaper model.
    expect(at(0.9, 0.5)).toBe("cheap");
    expect(t.cells.every((c) => c.owner.id !== "beaten")).toBe(true);
  });
  it("finds the terrace under a point of the flat map", () => {
    const L = lens(MAP, 800, 600, { l: 40, r: 40, t: 40, b: 40 }), [x, y] = project(L, [worldX(0.9), 0.9 * HIGH, worldZ(0.9)]), hit = rayHit(t, L, x, y)!;
    expect(hit.cell?.owner.id).toBe("best");
    expect(hit.bx).toBeCloseTo(0.9, 3);
    expect(hit.bz).toBeCloseTo(0.9, 3);
    expect(rayHit(t, L, -500, -500)).toBeUndefined();
  });
  it("stands each model at the corner of its budget", () => expect(floorOf(points[0])).toEqual({ bx: expect.closeTo(0.2, 9), bz: expect.closeTo(0.2, 9) }));
});
