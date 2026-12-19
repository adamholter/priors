import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTasteBench, readTasteBench, TASTEBENCH_ID } from "./tastebench";
import { normalizeLabel } from "../../../src/data/normalize";
import { factsOf } from "../../../src/data/benchmark-facts";
import { sizeOf } from "../../../src/data/benchmark-size";
import { catalogEntry } from "../../../src/data/catalog";

const html = readFileSync(path.resolve("scripts/scrape/fixtures/tastebench/benchmark.html"), "utf8");

describe("TasteBench Visual Design", () => {
  const { benchmarks, rows } = parseTasteBench(html);
  const board = (id: string) => rows.filter((r) => r.benchmarkId === id).map((r) => [r.modelLabel, r.value]);

  it("reads the chart script, not the streamed copy before it, and every bar on every task board", () => {
    const bars = readTasteBench(html);
    expect(bars).toHaveLength(4 * 23);
    expect(bars[0]).toEqual({ task: "all", model: "Human design", context: "human", elo: 1463 });
  });

  it("ranks the prompt-only Elo across all tasks, the one context every model ran, with the human designs in the notice", () => {
    expect(board(TASTEBENCH_ID)).toEqual([
      ["GPT-6.3 Astra", 1217], ["Opus 5.5", 1048], ["Fable 5.2", 1034], ["Amazon Ergo 1.0", 852],
      ["Grok 4.7", 843], ["Gemini 4 Neon", 819], ["Muse Wonder", 789], ["Inkling 2 Small", 747],
    ]);
    const main = benchmarks.find((b) => b.id === TASTEBENCH_ID);
    expect(main).toMatchObject({ unit: "elo", higherIsBetter: true, defaultWeight: 0, variantLabel: "Prompt only", notice: "Professional designers' own designs score 1463 here." });
    expect(main?.variantOf).toBeUndefined();
  });

  it("offers the other contexts and the task types as views of the main board", () => {
    expect(benchmarks.map((b) => [b.id, b.variantLabel])).toEqual([
      [TASTEBENCH_ID, "Prompt only"],
      [`${TASTEBENCH_ID}-designer-world`, "Designer's world"],
      [`${TASTEBENCH_ID}-own-world`, "Model's own world"],
      [`${TASTEBENCH_ID}-web-apps`, "Web apps, prompt only"],
      [`${TASTEBENCH_ID}-websites`, "Websites, prompt only"],
      [`${TASTEBENCH_ID}-slides`, "Slides, prompt only"],
    ]);
    for (const b of benchmarks.slice(1)) expect(b.variantOf).toBe(TASTEBENCH_ID);
    expect(board(`${TASTEBENCH_ID}-designer-world`)[0]).toEqual(["GPT-6.3 Astra", 1225]);
    expect(board(`${TASTEBENCH_ID}-own-world`)).toContainEqual(["Grok 4.7", 681]);
    expect(board(`${TASTEBENCH_ID}-slides`)).toContainEqual(["Opus 5.5", 1234]);
    // Amazon Ergo was run with the prompt only, so the context views say so.
    expect(benchmarks.find((b) => b.id === `${TASTEBENCH_ID}-own-world`)?.notice).toBe("Professional designers' own designs score 1463 here. Amazon Ergo 1.0 was run with the prompt only.");
    expect(benchmarks.find((b) => b.id === `${TASTEBENCH_ID}-web-apps`)?.notice).toBe("Professional designers' own designs score 1683 here.");
  });

  it("fails on a task type or context it has not named", () => {
    expect(() => parseTasteBench(html.replace("deck: {", "video: {"))).toThrow(/new task type "video"/);
    expect(() => parseTasteBench(html.replace("m: 'models'", "m: 'agents'"))).toThrow(/new context "agents"/);
  });

  it("resolves every model the page names", () => {
    const ids = [...new Set(rows.map((r) => r.modelLabel))].map((l) => { const n = normalizeLabel(l); return n.ok ? n.modelId : `unmatched ${l}`; });
    expect(ids.sort()).toEqual(["aa-amazon-ergo", "aa-muse-wonder", "claude-fable-5.2", "claude-opus-5.5", "gemini-4-neon", "gpt-6.3-astra", "grok-4.7", "inkling-2-small"]);
  });

  it("has a catalog entry, facts and size for each board", () => {
    for (const b of benchmarks) expect(catalogEntry(b)?.d, b.id).toBeTruthy();
    expect(factsOf({ id: TASTEBENCH_ID })).toMatchObject({ test: "private", released: "2026-12-18", grading: "human-votes" });
    expect(sizeOf({ id: `${TASTEBENCH_ID}-slides`, variantOf: TASTEBENCH_ID })).toMatchObject({ tasks: 5577, votes: true });
  });
});
