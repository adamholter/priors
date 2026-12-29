import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../src/data/normalize";
import { PRINZBENCH_ID, parseSiteModels } from "./sources/prinzbench";

const site = JSON.parse(
  readFileSync(new URL("./fixtures/prinzbench/api-models-2026-11-30.json", import.meta.url), "utf8"),
);

describe("prinzbench v1.1 site (/api/models)", () => {
  it("sums legal and search, keeps sub-scores and ARL in details, best first", () => {
    const rows = parseSiteModels(site);
    expect(rows).toHaveLength(38);
    expect(rows[0]).toMatchObject({
      benchmarkId: PRINZBENCH_ID,
      modelLabel: "GPT-5.6 Sol Pro",
      value: 91,
      details: { legalResearch: 67, search: 24, earlyAccess: true },
    });
    const astra = rows.find((r) => r.modelLabel === "GPT-6.2 Astra")!;
    expect(astra).toMatchObject({
      effort: "max",
      value: 87,
      details: { legalResearch: 67, search: 20, arlWords: 290, earlyAccess: false },
    });
    expect(rows.find((r) => r.modelLabel === "Gemini 4 Neon")).toMatchObject({ effort: "xhigh", value: 78 });
    expect(rows.map((x) => x.value)).toEqual([...rows.map((x) => x.value)].sort((a, b) => b - a));
  });

  it("every site label resolves to a known model", () => {
    const unknown = parseSiteModels(site)
      .filter((x) => !normalizeLabel(x.modelLabel, x.effort).ok)
      .map((x) => x.modelLabel);
    expect(unknown).toEqual([]);
    const n = normalizeLabel("Qwen4-Max Thinking");
    expect(n.ok && n.modelId).toBe("qwen-4-max");
  });

  it("fails visibly on a changed shape or scale", () => {
    expect(() => parseSiteModels({ models: [] })).toThrow(/no models/);
    expect(() => parseSiteModels({ models: [{ name: "X", legal: "?", search: 1 }] })).toThrow(/changed shape/);
    expect(() => parseSiteModels({ models: [{ name: "X", legal: 80, search: 1 }] })).toThrow(/scale changed/);
  });
});
