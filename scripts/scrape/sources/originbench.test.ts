import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../../src/data/normalize";
import { ORIGINBENCH_ID, parseOriginBench } from "./originbench";

const js = readFileSync(new URL("../fixtures/originbench/originbench-data-2026-12-09.js.txt", import.meta.url), "utf8");

describe("OriginBench data file", () => {
  it("reads pass@5 per model, best first, with run coverage kept", () => {
    const r = parseOriginBench(js);
    expect(r.benchmarks[0]).toMatchObject({
      id: ORIGINBENCH_ID,
      higherIsBetter: true,
      unit: "percent",
      category: "coding",
    });
    expect(r.rows).toHaveLength(7);
    expect(r.rows[0]).toMatchObject({
      modelLabel: "GPT-6.1 Sol",
      effort: "medium",
      value: 77.7,
      details: { tasksSolved: 87, tasks: 112, gradedRuns: 336, runs: 460 },
    });
    expect(r.rows.at(-1)).toMatchObject({ modelLabel: "Muse Spark 1.3", value: 60.7 });
  });
  it("every label resolves to a known model", () => {
    const ids = parseOriginBench(js).rows.map((x) => {
      const n = normalizeLabel(x.modelLabel, x.effort);
      return n.ok ? n.modelId : `unknown:${x.modelLabel}`;
    });
    expect(ids.filter((i) => i.startsWith("unknown"))).toEqual([]);
    expect(ids).toContain("claude-opus-5.5");
  });
  it("fails visibly on a missing or reshaped file", () => {
    expect(() => parseOriginBench("<html></html>")).toThrow(/not found/);
    expect(() => parseOriginBench('window.OB={tasks:112,models:[{name:"X"}]};')).toThrow(/changed shape/);
  });
});
