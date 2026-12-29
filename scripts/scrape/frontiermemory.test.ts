import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { FRONTIERMEMORY_ID, parseFrontierMemory } from "./sources/frontiermemory";

const html = readFileSync(path.join(__dirname, "fixtures/frontiermemory-v1.1.html"), "utf8");
const v12 = readFileSync(path.join(__dirname, "fixtures/frontiermemory-v1.2-harnesses.html"), "utf8");
const dream = readFileSync(path.join(__dirname, "fixtures/frontiermemory.html"), "utf8");

describe("FrontierMemory", () => {
  it("reads each memory model's score from the model table, with its task agent, spread and cost kept aside", () => {
    const { rows, benchmarks } = parseFrontierMemory(html);
    expect(rows).toHaveLength(17);
    expect(benchmarks[0]).toMatchObject({
      id: FRONTIERMEMORY_ID,
      name: "FrontierMemory v1.1",
      version: "1.1",
      higherIsBetter: true,
      eligibleForDefault: false,
      unit: "percent",
    });
    expect(rows[0]).toMatchObject({
      modelLabel: "Opus 5.5",
      effort: "max",
      value: 73.33,
      harness: "Letta Dream",
      details: { taskModel: "Opus 5.5 (max)", sdPts: 0, runs: 3, taskCostUsd: 3.42 },
    });
    // The task agent's spend is in the task cost, so it is never the memory model's own cost.
    expect(rows.every((r) => r.costUsd === undefined)).toBe(true);
    expect(rows.find((r) => r.modelLabel === "Gemini 4 Argon")?.details).toMatchObject({
      taskModel: "GPT-6 Sol (max)",
    });
    expect(rows.map((r) => normalizeLabel(r.modelLabel, r.effort).ok).every(Boolean)).toBe(true);
  });
  it("reads the v1.2 table (December 2026): every row, the hidden ones and each memory harness included, effort from the tooltip", () => {
    const { rows, benchmarks } = parseFrontierMemory(v12);
    expect(benchmarks[0]).toMatchObject({ name: "FrontierMemory v1.2", version: "1.2" });
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({
      modelLabel: "Fable 5.2",
      effort: "max",
      value: 82.22,
      harness: "Letta Dream",
      details: {
        taskModel: "Opus 5.5 (medium)",
        taskHarness: "Letta Code (0.34.82)",
        sdPts: 15.4,
        runs: 3,
        taskCostUsd: 0.51,
      },
    });
    // A model with a row per memory harness: all are kept, the build keeps the best.
    expect(rows.filter((r) => r.modelLabel === "Opus 5.5").map((r) => [r.harness, r.effort, r.value])).toEqual([
      ["Letta Dream", "max", 66.67],
      ["Claude Managed Agents", "high", 44.44],
      ["Prime Agent", "max", 37.78],
      ["Hermes Agent", "max", 24.44],
    ]);
    expect(rows.find((r) => r.harness === "OpenAI Agents SDK")?.details).toMatchObject({
      taskModel: "GPT-6 Sol (medium)",
      taskHarness: "Codex (0.160.1)",
    });
    expect(rows.at(-1)).toMatchObject({ modelLabel: "Muse Spark 1.3", value: 4.44 }); // behind "Show all"
    expect(rows.every((r) => r.costUsd === undefined)).toBe(true);
    expect(rows.map((r) => normalizeLabel(r.modelLabel, r.effort).ok).every(Boolean)).toBe(true);
  });
  it("reads the Letta Dream-only table (2026-12-23): one task agent for all, harness from the heading, baselines left out", () => {
    const { rows, benchmarks } = parseFrontierMemory(dream);
    expect(benchmarks[0]).toMatchObject({ name: "FrontierMemory v1.2", version: "1.2" });
    expect(rows).toHaveLength(28);
    expect(rows[0]).toMatchObject({
      modelLabel: "Opus 5.6",
      effort: "max",
      value: 77.78,
      harness: "Letta Dream",
      details: {
        taskModel: "Kimi K3.1 Pro (low)",
        taskHarness: "Letta Code (0.34.82)",
        sdPts: 3.8,
        runs: 3,
        taskCostUsd: 0.5,
      },
    });
    expect(rows.find((r) => r.modelLabel === "Gemini 4 Neon")).toMatchObject({ effort: "xhigh", value: 57.78 });
    expect(rows.at(-1)).toMatchObject({ modelLabel: "Kimi K3.1 Pro", value: 4.44 }); // behind "Show all"
    expect(rows.some((r) => /memory|Search only/.test(r.modelLabel))).toBe(false);
    expect(rows.every((r) => r.harness === "Letta Dream" && r.costUsd === undefined)).toBe(true);
    const bad = rows.filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok).map((r) => r.modelLabel);
    expect(bad).toEqual([]);
  });
  it("fails loudly when the table is gone", () => {
    expect(() => parseFrontierMemory("<html></html>")).toThrow(/model table not found/);
  });
});
