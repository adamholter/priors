import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyCatalog } from "../../../src/data/catalog";
import { parseSiliconVal } from "./siliconval";

const entry = { name: "Gemini 4 Neon", group: "Gemini 4 Neon", org: "Google DeepMind", basis: "estimated" };
const data = {
  cats: ["SWE", "Security", "AI / ML", "Systems"],
  tiers: ["hard", "easy", "medium"],
  tasks: [
    [0, 0, 3, 20],
    [1, 1, 1, 80],
    [2, 1, 1, 20],
    [3, 2, 1, 20],
  ],
  entries: [
    entry,
    { ...entry, name: "Gemini 4 Neon (Pi harness)" },
    { name: "Step 5", group: "Step 5", org: "StepFun", effort: "max", basis: "logged" },
  ],
  runs: [
    [0, 0, 60, 2, 12],
    [0, 1, 40, 6, null],
    [1, 0, 0, 8, 36],
    [1, 1, 80, null, 12],
    [2, 0, 20, 0, null],
    [2, 1, 80, 4, 10],
    [2, 2, 20, null, 0],
    [2, 3, 20, null, null],
  ],
};
// Step 5's own field says max. The page shows the ladder's effort.
const EFF = {
  "Step 5": {
    base: "xhigh",
    ladder: ["high", "xhigh"],
    score: { high: -15, xhigh: 0 },
    cost: { high: 0.5, xhigh: 1 },
    time: { high: 0.4, xhigh: 1 },
  },
};
const page = (runs = data.runs, est: object = EFF, entries: object[] = data.entries) =>
  `<title>SiliconVal v1</title><script>const D=${JSON.stringify({ ...data, runs, entries })};\nconst EFF=${JSON.stringify(est)};</script>`;

describe("SiliconVal", () => {
  it("scales each setup against the whole slice before averaging, with separate denominators for missing metrics", () => {
    const { rows, benchmarks } = parseSiliconVal(page());
    expect(applyCatalog(benchmarks).missing).toEqual([]);
    expect(benchmarks.filter((b) => b.variantOf === "siliconval")).toHaveLength(8);
    const neon = rows.filter((r) => r.modelLabel === entry.group);
    const overall = neon.find((r) => r.benchmarkId === "siliconval")!;
    // Weighted mean gaps are +20 and -15. The full set has 70 points above parity and 30 below.
    expect(overall.value).toBeCloseTo((20 / 70 - 15 / 30) * 50);
    expect(overall).toMatchObject({
      effortUnstated: true,
      durationSec: 21,
      details: {
        tasks: 4,
        scoredTasks: 2,
        solveRate: 37.5,
        apiCostPerTaskUsd: 5.5,
        costBasis: "estimated",
      },
    });
    expect(overall.costUsd).toBeUndefined();
    expect(neon.find((r) => r.benchmarkId === "siliconval-hard")?.value).toBe(-25);
    expect(neon.find((r) => r.benchmarkId === "siliconval-security")?.value).toBe(-25);
    expect(neon.find((r) => r.benchmarkId === "siliconval-solve")?.value).toBe(37.5);
    expect(neon.some((r) => r.benchmarkId === "siliconval-medium")).toBe(false);
  });

  it("keeps parity and zero-dollar runs", () => {
    const { rows } = parseSiliconVal(page());
    expect(rows.find((r) => r.modelLabel === "Step 5" && r.benchmarkId === "siliconval")).toMatchObject({
      value: 0,
      effort: "xhigh",
      costUsd: 1,
      durationSec: 5,
      details: { solveRate: 0 },
    });
  });

  it("adds the author's estimates for the efforts it did not run, on the overall score only", () => {
    const step = parseSiliconVal(page()).rows.filter((r) => r.modelLabel === "Step 5" && r.effort === "high");
    expect(step).toHaveLength(1);
    expect(step[0]).toMatchObject({
      benchmarkId: "siliconval",
      costUsd: 0.5,
      durationSec: 2,
      estimated: true,
      note: "score estimated by the author from its runs at xhigh",
    });
    expect(step[0].value).toBeCloseTo(-15);
  });

  it("moves an estimate in task points, so it can cross human parity", () => {
    const est = {
      "Gemini 4 Neon": {
        base: "high",
        ladder: ["high", "xhigh"],
        score: { high: -10.7, xhigh: 10 },
        cost: { high: 1, xhigh: 2 },
        time: { high: 1, xhigh: 2 },
      },
    };
    const neon = parseSiliconVal(
      page(
        data.runs,
        est,
        data.entries.map((e) => ({ ...e, basis: "priced" })),
      ),
    ).rows.filter((r) => r.benchmarkId === "siliconval" && r.modelLabel === "Gemini 4 Neon");
    // 70 points above parity, 30 below: the gap is 10% of 70 plus 10.7% of 30.
    expect(neon[0]).toMatchObject({ effort: "high", costUsd: 5.5, details: { costBasis: "priced" } });
    expect(neon[1].value).toBeCloseTo((neon[0].value * 0.3 + 7 + 3.21) / 0.7);
    expect(neon[1].costUsd).toBe(11);
  });

  it("rejects a page without efforts, with efforts for a model it does not list, or with an effort it gives no estimate", () => {
    expect(() => parseSiliconVal(page().replace("EFF", "X"))).toThrow(/missing reasoning efforts/);
    expect(() => parseSiliconVal(page(data.runs, { Other: EFF["Step 5"] }))).toThrow(/unknown model, Other/);
    expect(() => parseSiliconVal(page(data.runs, { "Step 5": { ...EFF["Step 5"], score: { xhigh: 0 } } }))).toThrow(
      /no estimate for Step 5 at high/,
    );
  });

  it("rejects a missing payload, duplicate runs and invalid references", () => {
    expect(() => parseSiliconVal("<html></html>")).toThrow(/missing leaderboard/);
    for (const extra of [data.runs[0], [0, 99, 50, 2, 0], [12, 0, 50, 2, 0]]) {
      expect(() => parseSiliconVal(page([...data.runs, extra]))).toThrow(/invalid or duplicate/);
    }
  });

  it("reads the live page of 2026-12-18 (efforts as `EFF`, estimates without margins)", () => {
    const { rows, benchmarks } = parseSiliconVal(
      readFileSync(new URL("../fixtures/siliconval/page-2026-12-18.html", import.meta.url), "utf8"),
    );
    expect(benchmarks).toHaveLength(9);
    expect(rows).toHaveLength(313);
    const astra = rows.filter((r) => r.benchmarkId === "siliconval" && r.modelLabel === "GPT-6.3 Astra");
    expect(astra.map((r) => [r.effort, r.estimated ?? false])).toEqual([
      ["xhigh", false],
      ["medium", true],
      ["high", true],
    ]);
    expect(astra[0].value).toBeCloseTo(15.2, 1);
    expect(astra[1]).toMatchObject({ note: "score estimated by the author from its runs at xhigh" });
    expect(astra[1].value).toBeCloseTo(8.4, 1);
    expect(astra[1].costUsd! / astra[0].costUsd!).toBeCloseTo(0.414, 3);
  });
});
