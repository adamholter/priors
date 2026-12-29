import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { COLLEAGUE_ID, parseColleagueBench } from "./sources/colleague-bench";

const html = readFileSync(new URL("./fixtures/colleague-bench/page-2026-12-01.html", import.meta.url), "utf8");

describe("Colleague-bench", () => {
  it("reads every model with score, interval, pass rate and per-task cost", () => {
    const rows = parseColleagueBench(html);
    expect(rows).toHaveLength(21);
    expect(rows[0]).toMatchObject({
      benchmarkId: COLLEAGUE_ID,
      modelLabel: "GPT-6.2 Astra",
      effort: "high",
      value: 61.7,
      costUsd: 0.65,
      details: { passPct: 65, ci95Pct: [58, 65.5], outputTokensPerTask: 4400, turnsPerTask: 48, toolCallsPerTask: 104 },
    });
    expect(rows.find((r) => r.modelLabel === "Gemini 4 Hydrogen")).toMatchObject({ value: 54.1, costUsd: 0.26 });
    expect(rows.at(-1)).toMatchObject({ modelLabel: "GLM-5.3", value: 24.8 });
    expect(rows.every((r) => typeof r.costUsd === "number")).toBe(true);
  });
  it("every label resolves to a known model", () => {
    const unknown = parseColleagueBench(html)
      .filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok)
      .map((r) => r.modelLabel);
    expect(unknown).toEqual([]);
  });
  it("reads the 2026-12-12 markup: pass rates from the row's data attributes, turns from the cost table", () => {
    const rows = parseColleagueBench(
      readFileSync(new URL("./fixtures/colleague-bench/page-2026-12-13.html", import.meta.url), "utf8"),
    );
    expect(rows).toHaveLength(24);
    expect(rows[0]).toMatchObject({
      modelLabel: "GPT-6.3 Astra",
      value: 62.1,
      costUsd: 0.91,
      details: {
        passPct: 67.5,
        passBothPct: 61,
        passAnyPct: 74,
        ci95Pct: [58.3, 65.8],
        outputTokensPerTask: 5100,
        turnsPerTask: 68,
        toolCallsPerTask: 129,
      },
    });
    // Same model, same numbers as on 2026-12-01's page.
    expect(rows[1]).toMatchObject({
      modelLabel: "GPT-6.2 Astra",
      value: 61.7,
      costUsd: 0.65,
      details: { passPct: 65, turnsPerTask: 48 },
    });
    expect(rows.filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok).map((r) => r.modelLabel)).toEqual([]);
  });
  it("throws on a changed page", () => {
    expect(() => parseColleagueBench("<html></html>")).toThrow(/no results board/);
  });
});
