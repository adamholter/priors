import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeLabel } from "../../../src/data/normalize";
import { VISITBENCH_ID, parseVisitBench } from "./visitbench";

const html = readFileSync(path.resolve("scripts/scrape/fixtures/visitbench/page-2026-11-29.html"), "utf8");

describe("VisitBench", () => {
  const { rows, benchmark } = parseVisitBench(html);
  it("reads all 32 models with the site's score, rank and columns", () => {
    expect(rows).toHaveLength(32);
    expect(rows.slice(0, 3).map((r) => [r.modelLabel, r.value, r.rank, r.labHint])).toEqual([
      ["Gemini 4 Neon", 82.4, 1, "Google"], ["Claude Opus 5.5", 82.2, 2, "Anthropic"], ["Qwen 4 Max", 82.2, 2, "Alibaba"],
    ]);
    expect(rows.at(-1)).toMatchObject({ modelLabel: "gpt-oss-20b", value: 26, rank: 32, labHint: "OpenAI", effortUnstated: true });
    expect(rows[1]).toMatchObject({ harness: "anthropic/claude-opus-5.5", durationSec: 48 });
    expect(rows[1].details).toMatchObject({ visitsCorrectPct: 92.2, emergenciesCaught: 47, forbiddenMedicinePct: 3.4, failedCallsPct: 0, byCase: { spanish: 91.8 } });
    expect(benchmark).toMatchObject({ id: VISITBENCH_ID, lastUpdated: "29 November 2026", category: "professional" });
  });
  it("names every model so Priors can file it", () => {
    for (const r of rows) expect(normalizeLabel(r.modelLabel).ok, r.modelLabel).toBe(true);
    expect(rows.find((r) => r.harness === "google/gemma-4-31b-it")?.modelLabel).toBe("Gemma 4 31B");
  });
  it("fails loudly when a column changes", () => {
    expect(() => parseVisitBench(html.replace("<th data-low>False 911</th>", "<th>False alarms</th>"))).toThrow(/T1 columns/);
  });
});
