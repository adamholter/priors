import { describe, expect, it } from "vitest";
import type { IndexConfig } from "@/engine";
import { derivedMixName, renamed, replaces, withHonestAA, wronglyAA } from "./mix-name";

const snap = {
  benchmarks: [
    { id: "aime", name: "AIME 2025", shortName: "AIME" },
    { id: "crit", name: "CritPt" },
    { id: "x", name: "X" },
    { id: "y", name: "Y" },
  ],
};
const mix = (weights: Record<string, number>) => ({ weights }) as IndexConfig;

describe("derivedMixName", () => {
  it("names a mix by its benchmarks, heaviest first, using short names", () => {
    expect(derivedMixName(snap, mix({ crit: 70, aime: 30 }), [])).toBe("CritPt + AIME");
  });
  it("numbers a name that is taken", () => {
    expect(derivedMixName(snap, mix({ aime: 1 }), ["AIME", "AIME 2"])).toBe("AIME 3");
  });
  it("keeps a long name to 60 characters", () => {
    const long = { benchmarks: [{ id: "l", name: "L".repeat(90) }] };
    expect(derivedMixName(long, mix({ l: 1 }), [])).toHaveLength(60);
  });
});

// The ranking on Adam's phone on 24 December: the assistant had swapped "AA-II" for six finance benchmarks on the 5th and left the name.
const finance = {
  "bg-dayjob-finance": 25,
  "gdpx-finance": 20,
  "julius-deepfinance": 20,
  "vals-finance-agent-v2.1": 15,
  "vals-finance-index": 10,
  "aa-analyst-agent": 10,
};
const evaluations = {
  "aa-briefcase": 15,
  "aa-frontiercode-2-0": 15,
  "aa-terminalbench-v4-1": 10,
  "aa-hle-diamond": 10,
};
const board = {
  benchmarks: [
    { id: "aa-intelligence-index-v5.1.1", name: "AA Intelligence Index v5.1.1", shortName: "AA Index v5.1.1" },
    { id: "aa-intelligence-index-v5.0.2", name: "AA Intelligence Index v5.0.2" },
    { id: "bg-dayjob-finance", name: "DayJob Finance" },
    { id: "aime", name: "AIME" },
    { id: "crit", name: "CritPt" },
  ],
} as unknown as Parameters<typeof withHonestAA>[0];
const saved = (name: string, weights: Record<string, number>, more: Partial<IndexConfig> = {}) =>
  ({
    id: "i0",
    name,
    weights,
    required: [],
    cutoff: 5,
    estimateMissing: true,
    variants: "all",
    ...more,
  }) as IndexConfig;

describe("a ranking and its name", () => {
  it("opens another ranking beside one the visitor named, under its own name", () => {
    const was = saved("AA-II", evaluations),
      next = { ...was, weights: finance };
    expect(replaces(board, was, next)).toBe(true);
    expect(renamed(board, was, next, ["AA-II"], true).name).toBe("DayJob Finance + 5 more");
  });
  it("leaves a name someone chose through edits, and a reweighed mix where it is", () => {
    const was = saved("My coding mix", { aime: 50, crit: 50 });
    for (const weights of [{ aime: 90, crit: 10 }, { aime: 50, crit: 50, "gdpx-finance": 40 }, { aime: 50 }]) {
      const next = { ...was, weights: weights as Record<string, number> };
      expect(replaces(board, was, next)).toBe(false);
      expect(renamed(board, was, next, [was.name])).toBe(next);
    }
  });
  it("renames what nobody named as its benchmarks change, and changes it in place", () => {
    const aa = saved("Artificial Analysis Index v5.1.1", { "aa-intelligence-index-v5.1.1": 100 });
    expect(replaces(board, aa, { ...aa, weights: finance })).toBe(false);
    const mixed = renamed(board, aa, { ...aa, weights: { ...aa.weights, crit: 40 } }, [aa.name]);
    expect(mixed.name).toBe("AA Index v5.1.1 + CritPt");
    expect(renamed(board, mixed, { ...mixed, weights: { crit: 40, aime: 60 } }, [mixed.name]).name).toBe(
      "AIME + CritPt",
    );
    expect(renamed(board, aa, { ...aa, weights: { "aa-intelligence-index-v5.1.1": 40 } }, [aa.name]).name).toBe(
      aa.name,
    );
    expect(renamed(board, aa, { ...aa, name: "Mine", weights: finance }, [aa.name]).name).toBe("Mine");
  });
});

describe("rankings saved under Artificial Analysis' name", () => {
  it("puts the index back under the name and keeps the mix that was there", () => {
    const was = saved("AA-II", finance, {
        excludeModels: ["glm-5.4"],
        costSource: "aa" as IndexConfig["costSource"],
        costBasis: "api",
      }),
      other = saved("AA-Coding", { "aa-frontiercode-2-0": 50, aime: 50 }, { id: "i1" });
    const [index, mix, coding, ...rest] = withHonestAA(board, [was, other], true);
    expect(index).toMatchObject({
      id: "i0",
      name: "AA-II",
      weights: { "aa-intelligence-index-v5.1.1": 100 },
      excludeModels: ["glm-5.4"],
      costSource: "aa",
      costBasis: "api",
      estimateMissing: false,
    });
    expect(mix).toMatchObject({ name: "DayJob Finance + 5 more", weights: finance, excludeModels: ["glm-5.4"] });
    expect(mix.id).not.toBe(index.id);
    expect(coding).toBe(other);
    expect(rest).toEqual([]);
    expect(withHonestAA(board, [index, mix, coding], true)).toEqual([index, mix, coding]);
  });
  it("only renames in a link someone sent, and where the name was the site's own", () => {
    expect(withHonestAA(board, [saved("AA-II", finance)], false).map((i) => i.name)).toEqual([
      "DayJob Finance + 5 more",
    ]);
    expect(withHonestAA(board, [saved("Artificial Analysis Index v5.0.2", finance)], true).map((i) => i.name)).toEqual([
      "DayJob Finance + 5 more",
    ]);
  });
  it("knows the index's names from the names of its parts", () => {
    for (const name of [
      "AA-II",
      "AA II",
      "AAII",
      "aa index",
      "AA",
      "Artificial Analysis",
      "Artificial Analysis Intelligence Index",
      "Artificial Analysis Index v5.0.2 copy",
      "AA-II 2",
    ])
      expect(wronglyAA(saved(name, finance)), name).toBe(true);
    for (const name of ["AA-Coding", "AA vs mine", "Aardvark", "My AA-II", "Artificial Analysis coding"])
      expect(wronglyAA(saved(name, finance)), name).toBe(false);
    expect(wronglyAA(saved("AA-II", evaluations))).toBe(false);
    expect(wronglyAA(saved("AA-II", {}))).toBe(false);
  });
});
