import { describe, expect, it } from "vitest";
import { withCatalog } from "../../../src/data/catalog";
import { categoryName } from "../../../src/data/categories";
import { parseTifinaghBench } from "./tifinaghbench";

describe("TifinaghBench", () => {
  it("keeps the official vocabulary score, confidence interval and run provenance under Languages", () => {
    const result = parseTifinaghBench({
      updated: "2026-12-11T21:06:44.333Z",
      models: [
        {
          name: "Gemini 4 Argon",
          slug: "opencode-go-gemini-4-argon-high",
          model: "opencode-go/gemini-4-argon",
          harness: "OpenCode",
          reasoning: "high",
          score: 37.8,
          score_95_interval: [36.7, 38.9],
          score_strict: 36.8,
          script_score: 96.9,
          reading: 54.4,
          writing: 21.3,
          by_dialect: { ircam: 32, tarifit: 32.1, kabyle: 49.3 },
          cost_usd: 31.76,
        },
      ],
    });
    const b = withCatalog(result.benchmarks[0]);
    expect(categoryName(b.category)).toBe("Languages");
    expect(b).toMatchObject({
      id: "tifinaghbench",
      unit: "score",
      lastUpdated: "2026-12-11",
      normalization: { min: 0, max: 100 },
      defaultWeight: 0,
    });
    expect(b.description).toContain("Tarifit");
    expect(result.rows[0]).toMatchObject({
      value: 37.8,
      ci: [36.7, 38.9],
      effort: "high",
      harness: "OpenCode",
      sourceUrl: "https://tifinaghbench.ic-labs.cloud/en/models/opencode-go-gemini-4-argon-high",
      details: {
        reading: 54.4,
        writing: 21.3,
        strict: 36.8,
        scriptScore: 96.9,
        byDialect: { tarifit: 32.1 },
        runCostUsd: 31.76,
      },
    });
    expect(result.rows[0].costUsd).toBeUndefined();
  });

  it("leaves the harness default unset, skips incomplete runs and preserves zero", () => {
    const { rows } = parseTifinaghBench({
      models: [
        { name: "Hy4 Flash", reasoning: "default", score: 14.9 },
        { name: "Pending", score: null, script_score: 90 },
        { name: "Other", score: 0, score_95_interval: [0, 0] },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ modelLabel: "Hy4 Flash", effortUnstated: true });
    expect(rows[0].effort).toBeUndefined();
    expect(rows[1]).toMatchObject({ value: 0, ci: [0, 0] });
  });

  it("rejects bad or unfinished feeds so the existing scores can carry forward", () => {
    for (const score of [null, NaN, -1, 101])
      expect(() => parseTifinaghBench({ models: [{ name: "A", score }] })).toThrow("TifinaghBench");
    expect(() => parseTifinaghBench({ models: [] })).toThrow("no complete runs");
  });
});
