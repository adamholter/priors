import { describe, expect, it } from "vitest";
import type { Datum } from "./three-d";
import { buildTerrain, cellAt } from "./terrain";

/** `good` is across, up, depth, 1 the better end. */
const model = (id: string, good: [number, number, number], frontier = true) =>
  ({ id, modelId: id, good, frontier, gap: 1, color: "red" }) as unknown as Datum;
// A cheap weak model, a dearer better one, and one beaten by it.
const points = [
  model("cheap", [0.8, 0.4, 0.8]),
  model("best", [0.2, 0.9, 0.2]),
  model("beaten", [0.1, 0.3, 0.1], false),
];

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
});
