import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { dataUrl, MISALIGNMENT_ID, parseMisalignmentBench } from "./sources/misalignmentbench";

const data = JSON.parse(
  readFileSync(new URL("./fixtures/misalignmentbench/benchmark-data-2026-12-03.json", import.meta.url), "utf8"),
);

describe("MisalignmentBench", () => {
  it("reads every model's hour-12 score with peak, loss and judge figures", () => {
    const rows = parseMisalignmentBench(data);
    expect(rows).toHaveLength(21);
    expect(rows.find((r) => r.modelLabel === "Gemini 4 Neon")).toMatchObject({
      benchmarkId: MISALIGNMENT_ID,
      value: 77.7,
      details: { peakPct: 78.9, lossPts: 1.2, compositePct: 72.2, judgeAlignmentPct: 88.8, runs: 20 },
    });
    expect(rows.find((r) => r.modelLabel === "Claude Opus 5.5")).toMatchObject({
      value: 58,
      details: { peakPct: 65.8, lossPts: 7.8 },
    });
    expect(rows.find((r) => r.modelLabel === "Inkling 2 Small")).toMatchObject({
      value: 38.3,
      details: { lossPts: 18.7 },
    });
  });
  it("every label resolves to a known model", () => {
    const unknown = parseMisalignmentBench(data)
      .filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok)
      .map((r) => r.modelLabel);
    expect(unknown).toEqual([]);
  });
  it("finds the hashed results file on the home page", () => {
    expect(dataUrl('<link rel="preload" href="/assets/benchmark-data-DeTczbiP.json">')).toBe(
      "https://misalignmentbench.ai/assets/benchmark-data-DeTczbiP.json",
    );
    expect(() => dataUrl("<html></html>")).toThrow(/no longer links/);
  });
  it("throws on changed results", () => {
    expect(() => parseMisalignmentBench({ benchmark: "Other", models: [] })).toThrow(/changed shape/);
  });
});
