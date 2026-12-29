import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import {
  BY_EFFORT,
  checkStudy,
  COST,
  HARNESSES,
  PASS,
  SHELLBENCH_ID,
  shellBenchResult,
  TABLE_SHA256,
} from "./sources/shellbench";

const read = (name: string) => readFileSync(new URL(`./fixtures/shellbench/${name}`, import.meta.url), "utf8");
const post = read("december-update-2026-12-03.md"),
  release = read("release-2026-12-03.md");
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe("ShellBench", () => {
  const { benchmarks, rows } = shellBenchResult();

  // The numbers are copied from a figure and a paper, so the study's own averages check the copying.
  it("each model's harness figures average to its overall figure", () => {
    for (const [model, byHarness, overall] of PASS)
      expect(Math.abs(mean(byHarness.filter((v) => v != null)) - overall), model).toBeLessThan(0.1);
  });
  it("each harness's mean over the 18 shared models is the study's", () => {
    const shared = PASS.filter(([, byHarness]) => byHarness.every((v) => v != null));
    expect(shared).toHaveLength(18);
    [42.96, 44.73, 43.0, 42.23, 42.35].forEach((said, i) =>
      expect(Math.abs(mean(shared.map(([, v]) => v[i]!)) - said), HARNESSES[i].name).toBeLessThan(0.05),
    );
  });
  it("the paper's effort figures and dollars agree with themselves", () => {
    for (const [model, [low, mid, high]] of Object.entries(BY_EFFORT))
      expect(Math.abs(mean([low, mid, high]) - PASS.find(([m]) => m === model)![2]), model).toBeLessThan(0.1);
    for (const [model, [oc, pi, hermes, codex, cc, average]] of Object.entries(COST))
      expect(
        Math.abs(mean([oc, pi, hermes, codex, cc].filter((v) => v != null)) - average) / average,
        model,
      ).toBeLessThan(0.04);
  });

  it("has 19 models on the main board and each harness's board beside it", () => {
    const count = (id: string) => rows.filter((r) => r.benchmarkId === id).length;
    expect(benchmarks.map((b) => b.id)).toEqual([SHELLBENCH_ID, ...HARNESSES.map((h) => `${SHELLBENCH_ID}-${h.id}`)]);
    expect([count(SHELLBENCH_ID), ...HARNESSES.map((h) => count(`${SHELLBENCH_ID}-${h.id}`))]).toEqual([
      19, 19, 19, 18, 19, 19,
    ]);
    expect(rows.find((r) => r.benchmarkId === SHELLBENCH_ID && r.modelLabel === "GPT-6.1 Sol")).toMatchObject({
      value: 61.4,
      costUsd: 0.19,
      details: {
        passedAllThreePct: 45.8,
        byHarnessPct: { Codex: 63.6 },
        byEffortPct: { low: 59.4, medium: 61.8, high: 63 },
      },
    });
    expect(
      rows.find((r) => r.benchmarkId === "shellbench-claude-code" && r.modelLabel === "GPT-6 Astra"),
    ).toMatchObject({ value: 55.4, costUsd: 1.27, harness: "Claude Code" });
    expect(rows.find((r) => r.modelLabel === "Hy4")!.costUsd).toBe(0.085);
    expect(rows.find((r) => r.modelLabel === "Inkling 2 Small")!.costUsd).toBeUndefined();
  });
  it("every label resolves to a known model, the DeepSeek checkpoints by name", () => {
    expect(rows.filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok).map((r) => r.modelLabel)).toEqual([]);
    const ids = new Set(
      rows.map((r) => {
        const n = normalizeLabel(r.modelLabel);
        return n.ok ? n.modelId : "";
      }),
    );
    expect(ids.size).toBe(19);
    expect([ids.has("deepseek-v4.1-flash-1017"), ids.has("deepseek-v4-pro-0813")]).toEqual([true, true]);
  });

  it("accepts the study it copied", () => {
    expect(() => checkStudy(post, release, TABLE_SHA256)).not.toThrow();
  });
  it("fails on a new post, new figures or a replaced table", () => {
    expect(() =>
      checkStudy(post, `${release}\n[January](https://openclaw.ai/blog/shellbench-january-update)`, TABLE_SHA256),
    ).toThrow(/new post: shellbench-january-update/);
    expect(() => checkStudy(post.replaceAll("84,600 attempts", "99,000 attempts"), release, TABLE_SHA256)).toThrow(
      /no longer says/,
    );
    expect(() => checkStudy(post, release, "0".repeat(64))).toThrow(/replaced/);
  });
});
