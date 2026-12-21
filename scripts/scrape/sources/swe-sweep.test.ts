import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseSweep, readSweep, SWE_SWEEP_ID } from "./swe-sweep";
import { normalizeLabel } from "../../../src/data/normalize";
import { factsOf } from "../../../src/data/benchmark-facts";
import { sizeOf } from "../../../src/data/benchmark-size";
import { catalogEntry } from "../../../src/data/catalog";

const html = readFileSync(path.resolve("scripts/scrape/fixtures/swe-sweep/home.html"), "utf8");

describe("SWE-sweep", () => {
  const { benchmarks, rows } = parseSweep(html);

  it("reads every row's exact values, with the effort split from the name and cost per repository as the cost", () => {
    expect(readSweep(html)).toMatchObject({ updated: "December 16, 2026" });
    expect(rows).toHaveLength(31);
    expect(rows[0]).toMatchObject({ benchmarkId: SWE_SWEEP_ID, modelLabel: "Astra 6.2", effort: "max", value: 12.91, sourceUrl: "https://swesweep.com/model/astra-6-2-max/" });
    expect(rows[0].costUsd).toBeCloseTo(27.53, 2);
    expect(rows.find((r) => r.modelLabel === "Gemini 4 Carbon")?.effort).toBeUndefined();
    expect(benchmarks[0]).toMatchObject({ unit: "percent", category: "coding", defaultWeight: 0 });
  });

  it("fails when the table's columns change", () => {
    expect(() => parseSweep(html.replace("<th class=\"col-agent\">Agent</th>", ""))).toThrow(/columns/);
  });

  it("resolves every model, reading its codename-first OpenAI names as the GPT models", () => {
    const ids = rows.map((r) => { const n = normalizeLabel(r.modelLabel, r.effort); return n.ok ? `${n.modelId}@${n.effort ?? "default"}` : `unmatched ${r.modelLabel}`; });
    expect(ids.filter((i) => i.startsWith("unmatched"))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(["gpt-6.2-astra@max", "gpt-6-astra@default", "gpt-5.6-luna@high", "gpt-6.1-terra@max", "minimax-m3.1@max", "glm-5.3-flash@high"]));
  });

  it("has a catalog entry, facts and size", () => {
    expect(catalogEntry(benchmarks[0])?.d).toBeTruthy();
    expect(factsOf({ id: SWE_SWEEP_ID })).toMatchObject({ test: "public", grading: "automatic" });
    expect(sizeOf({ id: SWE_SWEEP_ID })).toMatchObject({ tasks: 100 });
  });
});
