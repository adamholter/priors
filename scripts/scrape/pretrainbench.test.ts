import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { leftOut, parsePretrain, PRETRAIN_ID, pretrainBenchmark } from "./sources/pretrainbench";

const read = (name: string) => readFileSync(new URL(`./fixtures/pretrainbench/${name}`, import.meta.url), "utf8");
const runs = JSON.parse(read("runs-2026-12-04.json")),
  bench = JSON.parse(read("benchmarks-v3-2026-12-04.json")),
  config = read("config-2026-12-04.js");

describe("PreTrainBench", () => {
  const { rows, updated } = parsePretrain(runs, bench, leftOut(config));
  const of = (label: string) => rows.find((r) => r.modelLabel === label)!;

  it("averages each agent's three leaderboard runs, as the site does", () => {
    expect(rows.map((r) => [r.modelLabel, Math.round(r.value * 10) / 10])).toEqual([
      ["gemini-4-neon", 35.6],
      ["gpt-6.2-astra", 34.7],
      ["claude-opus-5-5", 31.8],
      ["kimi-k3.1-pro", 30.4],
      ["gpt-6.2-sol", 27.9],
      ["claude-fable-5-2", 26.5],
      ["GLM-5.4", 25.8],
      ["claude-haiku-5-5", 25.5],
    ]);
    expect(rows.every((r) => r.benchmarkId === PRETRAIN_ID && r.note?.startsWith("mean of 3 runs"))).toBe(true);
    expect(of("gemini-4-neon")).toMatchObject({ effort: "xhigh", costUsd: 127 });
    expect(of("gemini-4-neon").ci![0]).toBeLessThan(33);
    expect(of("gemini-4-neon").ci![1]).toBeGreaterThan(38);
    expect(of("gemini-4-neon").durationSec).toBeGreaterThan(23 * 3600);
    expect(updated).toBe("2026-11-30");
  });

  it("leaves out ablations and the agent the site keeps off its tables", () => {
    expect(leftOut(config).has("meta/muse-wonder-full-1.0")).toBe(true);
    expect(rows.some((r) => /muse/i.test(r.modelLabel))).toBe(false);
    expect(parsePretrain(runs, bench, new Set()).rows.some((r) => /muse/i.test(r.modelLabel))).toBe(true);
  });

  it("carries test bits per byte with the leaderboard's weighting, and the score by task group", () => {
    const d = of("gpt-6.2-astra").details as {
      testBitsPerByteLoss: number;
      scoreByGroup: Record<string, number>;
      gpuCostUsd: number;
    };
    // Astra leads on bits per byte (lower is better) while Neon leads on the benchmarks.
    expect(Math.min(...rows.map((r) => (r.details as { testBitsPerByteLoss: number }).testBitsPerByteLoss))).toBe(
      d.testBitsPerByteLoss,
    );
    expect(Object.keys(d.scoreByGroup)).toEqual(["languageAndCommonsense", "knowledgeAndScience", "math", "code"]);
    expect(d.gpuCostUsd).toBeGreaterThan(1400);
  });

  it("files every agent under a model Priors knows, and stays out of default mixes", () => {
    const ids = rows.map((r) => {
      const n = normalizeLabel(r.modelLabel, r.effort);
      return n.ok ? n.modelId : `unknown ${r.modelLabel}`;
    });
    expect(ids).toEqual([
      "gemini-4-neon",
      "gpt-6.2-astra",
      "claude-opus-5.5",
      "kimi-k3.1",
      "gpt-6.2-sol",
      "claude-fable-5.2",
      "glm-5.4",
      "claude-haiku-5.5",
    ]);
    expect(pretrainBenchmark(updated)).toMatchObject({ defaultWeight: 0, eligibleForDefault: false, unit: "score" });
  });
});
