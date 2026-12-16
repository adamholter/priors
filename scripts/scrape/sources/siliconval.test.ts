import { describe, expect, it } from "vitest";
import { applyCatalog } from "../../../src/data/catalog";
import { parseSiliconVal } from "./siliconval";

const entry = { name: "Gemini 4 Neon", group: "Gemini 4 Neon", org: "Google DeepMind", basis: "estimated" };
const data = {
  cats: ["SWE", "Security", "AI / ML", "Systems"], tiers: ["hard", "easy", "medium"],
  tasks: [[0, 0, 3, 20], [1, 1, 1, 80], [2, 1, 1, 20], [3, 2, 1, 20]],
  entries: [entry, { ...entry, name: "Gemini 4 Neon (Pi harness)" },
    { name: "Step 5", group: "Step 5", org: "StepFun", effort: "max", basis: "logged" }],
  runs: [[0, 0, 60, 2, 12], [0, 1, 40, 6, null], [1, 0, 0, 8, 36], [1, 1, 80, null, 12],
    [2, 0, 20, 0, null], [2, 1, 80, 4, 10], [2, 2, 20, null, 0], [2, 3, 20, null, null]],
};
const page = (runs = data.runs) => `<title>SiliconVal v1</title><script>const D=${JSON.stringify({ ...data, runs })};</script>`;

describe("SiliconVal", () => {
  it("scales each setup against the whole slice before averaging, with separate denominators for missing metrics", () => {
    const { rows, benchmarks } = parseSiliconVal(page());
    expect(applyCatalog(benchmarks).missing).toEqual([]);
    expect(benchmarks.filter((b) => b.variantOf === "siliconval")).toHaveLength(8);
    const neon = rows.filter((r) => r.modelLabel === entry.group);
    const overall = neon.find((r) => r.benchmarkId === "siliconval")!;
    // Weighted mean gaps are +20 and -15. The full set has 70 points above parity and 30 below.
    expect(overall.value).toBeCloseTo((20 / 70 - 15 / 30) * 50);
    expect(overall).toMatchObject({ effortUnstated: true, durationSec: 21, details: {
      tasks: 4, scoredTasks: 2, solveRate: 37.5, apiCostPerTaskUsd: 5.5, costBasis: "estimated",
    } });
    expect(overall.costUsd).toBeUndefined();
    expect(neon.find((r) => r.benchmarkId === "siliconval-hard")?.value).toBe(-25);
    expect(neon.find((r) => r.benchmarkId === "siliconval-security")?.value).toBe(-25);
    expect(neon.find((r) => r.benchmarkId === "siliconval-solve")?.value).toBe(37.5);
    expect(neon.some((r) => r.benchmarkId === "siliconval-medium")).toBe(false);
  });

  it("keeps parity, zero-dollar runs and the released Step 5 separate from Preview", () => {
    const { rows } = parseSiliconVal(page());
    expect(rows.find((r) => r.modelLabel === "Step 5" && r.benchmarkId === "siliconval")).toMatchObject({
      value: 0, identity: { variantId: "step-5@max" }, costUsd: 1, durationSec: 5, details: { solveRate: 0 },
    });
  });

  it("rejects a missing payload, duplicate runs and invalid references", () => {
    expect(() => parseSiliconVal("<html></html>")).toThrow(/missing leaderboard/);
    for (const extra of [data.runs[0], [0, 99, 50, 2, 0], [12, 0, 50, 2, 0]]) {
      expect(() => parseSiliconVal(page([...data.runs, extra]))).toThrow(/invalid or duplicate/);
    }
  });
});
