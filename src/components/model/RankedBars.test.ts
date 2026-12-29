import { describe, expect, it } from "vitest";
import { byPlace } from "./RankedBars";

describe("byPlace", () => {
  it("puts the best place in its field first, the larger field on a tie, and rows with no place last", () => {
    const rows = [
      { key: "none" },
      { key: "half", rank: 6, of: 11 },
      { key: "first-small", rank: 1, of: 10 },
      { key: "first", rank: 1, of: 80 },
      { key: "last", rank: 40, of: 40 },
    ];
    expect(byPlace(rows).map((r) => r.key)).toEqual(["first", "first-small", "half", "last", "none"]);
  });
});
