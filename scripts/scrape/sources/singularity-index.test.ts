import { describe, expect, it } from "vitest";
import { parseSingularity } from "./singularity-index";

const ranked = { id: "a", name: "A", lab: "Lab", n: 42, ranked: true, si: 211.23, siLo: 210, siHi: 212 };
const parse = (...models: unknown[]) => parseSingularity({ date: "2026-12-16", models });

describe("Singularity Index", () => {
  it("imports published ranks, including five-result models and scores above 205, with optional intervals", () => {
    const { benchmarks, rows } = parse(
      ranked,
      { ...ranked, id: "b", n: 5, si: 170, siLo: null, siHi: null },
      { ...ranked, id: "anchor", ranked: false },
      { id: "provisional", n: 4, ranked: false },
    );
    expect(benchmarks[0]).toMatchObject({ id: "singularity-index", lastUpdated: "2026-12-16", unit: "score" });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      sourceModelId: "a",
      value: 211.23,
      ci: [210, 212],
      details: { results: 42, confidence: 0.9 },
    });
    expect(rows[1]).toMatchObject({ sourceModelId: "b", value: 170 });
    expect(rows[1].ci).toBeUndefined();
  });

  it("rejects incomplete or inconsistent updates", () => {
    expect(() => parse()).toThrow(/no ranked/);
    expect(() => parse(ranked, ranked)).toThrow(/Duplicate/);
    expect(() => parse({ ...ranked, siLo: null })).toThrow(/interval/);
    expect(() => parse({ ...ranked, siHi: 201 })).toThrow(/interval/);
  });
});
