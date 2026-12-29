import { describe, expect, it } from "vitest";
import { displayedRanks, tiesOf } from "./ranking-rows";

const row = (id: string, rank: number, text: string) => ({ id, rank, text });

describe("tiesOf", () => {
  it("groups neighbours with the same text and leaves single rows out", () => {
    const t = tiesOf([
      row("a", 1, "64.8"),
      row("b", 2, "62.2"),
      row("c", 3, "62.2"),
      row("d", 4, "62.2"),
      row("e", 5, "59.1"),
    ]);
    expect([...t.keys()]).toEqual(["b", "c", "d"]);
    expect(t.get("c")).toEqual({ first: 2, last: 4, size: 3, text: "62.2" });
  });
  it("keeps the first rank of a tie that follows a tied pair", () => {
    const t = tiesOf([row("a", 1, "9"), row("b", 2, "9"), row("c", 3, "8"), row("d", 4, "8")]);
    expect(t.get("a")?.first).toBe(1);
    expect(t.get("d")).toEqual({ first: 3, last: 4, size: 2, text: "8" });
  });
});

it("tracks displayed ties by model or effort, including ranks beyond the visible rows", () => {
  const entry = (model: string, effort: string, rank: number, score: number) => ({
    model: { id: model },
    variant: { id: model + effort },
    rank,
    score,
  });
  const a = entry("a", "high", 20, 72.03),
    b = entry("b", "low", 21, 72.01);
  expect(displayedRanks([a, b], false).get("b")).toBe(20);
  expect([...displayedRanks([a, b, entry("a", "low", 22, 71)], true)]).toEqual([
    ["ahigh", 20],
    ["blow", 20],
    ["alow", 22],
  ]);
});
