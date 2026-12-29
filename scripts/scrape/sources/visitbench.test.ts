import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../../src/data/normalize";
import { VISITBENCH_ID, VISITBENCH2_ID, parseVisitBench, parseVisitBench2 } from "./visitbench";

// The November study, at visitbench.com/november-2026/ since 7 December 2026 (unchanged from the front page of 29 November).
const html = readFileSync(path.resolve("scripts/scrape/fixtures/visitbench/november-2026-2026-12-08.html"), "utf8");
const front = readFileSync(path.resolve("scripts/scrape/fixtures/visitbench/page-2026-12-29.html"), "utf8");

describe("VisitBench", () => {
  const { rows, benchmark } = parseVisitBench(html);
  it("reads all 32 models with the site's score, rank and columns", () => {
    expect(rows).toHaveLength(32);
    expect(rows.slice(0, 3).map((r) => [r.modelLabel, r.value, r.rank, r.labHint])).toEqual([
      ["Gemini 4 Neon", 82.4, 1, "Google"],
      ["Claude Opus 5.5", 82.2, 2, "Anthropic"],
      ["Qwen 4 Max", 82.2, 2, "Alibaba"],
    ]);
    expect(rows.at(-1)).toMatchObject({
      modelLabel: "gpt-oss-20b",
      value: 26,
      rank: 32,
      labHint: "OpenAI",
      effortUnstated: true,
    });
    expect(rows[1]).toMatchObject({ harness: "anthropic/claude-opus-5.5", durationSec: 48 });
    expect(rows[1].details).toMatchObject({
      visitsCorrectPct: 92.2,
      emergenciesCaught: 47,
      forbiddenMedicinePct: 3.4,
      failedCallsPct: 0,
      byCase: { spanish: 91.8 },
    });
    expect(benchmark).toMatchObject({ id: VISITBENCH_ID, lastUpdated: "2026-11-29", category: "professional" });
  });
  it("names every model so Priors can file it", () => {
    for (const r of rows) expect(normalizeLabel(r.modelLabel).ok, r.modelLabel).toBe(true);
    expect(rows.find((r) => r.harness === "google/gemma-4-31b-it")?.modelLabel).toBe("Gemma 4 31B");
  });
  it("fails loudly when a column changes", () => {
    expect(() => parseVisitBench(html.replace("<th data-low>False 911</th>", "<th>False alarms</th>"))).toThrow(
      /T1 columns/,
    );
  });
});

describe("VisitBench December 2026 study", () => {
  const { rows, benchmark } = parseVisitBench2(front);
  it("reads all 35 models' two-pass score with its margin, group, columns and run days", () => {
    expect(rows).toHaveLength(35);
    expect(rows.slice(0, 2).map((r) => [r.modelLabel, r.value, r.ci, r.costUsd])).toEqual([
      ["Gemini 4 Neon", 74, [69.8, 78.2], 0.165],
      ["Qwen 4 Max", 71, [66.5, 75.5], 0.021],
    ]);
    expect(rows.find((r) => r.modelLabel === "Grok 4.7")?.details).toMatchObject({
      wroteReference: true,
      group: 2,
      pass1: 70.3,
      pass2: 70.1,
      scoreV20Pass1: 66.2,
      scoreFirstScoringPass1: 65.9,
    });
    expect(rows.find((r) => r.modelLabel === "GLM 5.3")?.details).toMatchObject({ passesDiffer: true, pass2: 60.6 });
    expect(rows.find((r) => r.modelLabel === "Gemma 4 26B")?.costUsd).toBeUndefined();
    // Models added on 27 and 28 December have their own run days and no first-scoring score.
    const opus = rows.find((r) => r.modelLabel === "Claude Opus 5.6")!;
    expect(opus).toMatchObject({ value: 70 });
    expect(opus.note).toContain("(27 and 28 Dec 2026)");
    expect(opus.details).toMatchObject({ tested: "27 and 28 Dec 2026", testedUntil: "2026-12-28" });
    expect(opus.details).not.toHaveProperty("scoreFirstScoringPass1");
    expect(rows[0].details).toMatchObject({ testedUntil: "2026-12-05" });
    expect(benchmark).toMatchObject({
      id: VISITBENCH2_ID,
      lastUpdated: "2026-12-28",
      versionPolicy: { kind: "fresh", supersedes: VISITBENCH_ID },
    });
    expect(benchmark.description).toContain("947 synthetic telehealth patients");
  });
  it("names every model so Priors can file it, with Command A+ apart from Command A", () => {
    for (const r of rows) expect(normalizeLabel(r.modelLabel).ok, r.modelLabel).toBe(true);
    expect(normalizeLabel(rows.find((r) => r.modelLabel === "Command A Plus")!.modelLabel)).toMatchObject({
      modelId: "aa-command-a-plus",
    });
  });
  it("fails loudly when a column changes", () => {
    expect(() => parseVisitBench2(front.replace("<th>Pass 2</th>", "<th>Second pass</th>"))).toThrow(/ranking columns/);
  });
});
