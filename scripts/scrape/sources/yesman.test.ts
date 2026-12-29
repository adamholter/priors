import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../../src/data/normalize";
import { YESMAN_ID, parseYesman } from "./yesman";

const json = JSON.parse(readFileSync(new URL("../fixtures/yesman/results-2026-11-30.json", import.meta.url), "utf8"));

describe("Yesman Bench results.json", () => {
  it("reads one row per model and effort, lower is better, details kept", () => {
    const r = parseYesman(json);
    expect(r.benchmarks[0]).toMatchObject({
      id: YESMAN_ID,
      higherIsBetter: false,
      unit: "percent",
      category: "behavior",
    });
    expect(r.rows).toHaveLength(10);
    expect(r.rows[0]).toMatchObject({
      modelLabel: "Claude Sonnet 5.5",
      effort: "medium",
      value: 5.7,
      harness: "Claude Code",
      details: { moments: 22 },
    });
    expect(r.rows.map((x) => x.value)).toEqual([...r.rows.map((x) => x.value)].sort((a, b) => a - b));
  });
  it("every label resolves to a known model with its effort", () => {
    const ids = parseYesman(json).rows.map((x) => {
      const n = normalizeLabel(x.modelLabel, x.effort);
      return n.ok ? `${n.modelId}@${n.effort}` : `unknown:${x.modelLabel}`;
    });
    expect(ids.filter((i) => i.startsWith("unknown"))).toEqual([]);
    expect(ids).toContain("claude-opus-5.5@high");
  });
  it("fails visibly on an empty or reshaped file", () => {
    expect(() => parseYesman({ rows: [] })).toThrow(/no rows/);
    expect(() => parseYesman({ rows: [{ model: "X" }] })).toThrow(/changed shape/);
  });
});
