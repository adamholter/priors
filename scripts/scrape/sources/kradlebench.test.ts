import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { KRADLE_ID, parseKradle } from "./kradlebench";
import { normalizeLabel } from "../../../src/data/normalize";
import { factsOf } from "../../../src/data/benchmark-facts";
import { sizeOf } from "../../../src/data/benchmark-size";
import { catalogEntry } from "../../../src/data/catalog";

const html = readFileSync(path.resolve("scripts/scrape/fixtures/kradlebench/home.html"), "utf8");

describe("KradleBench", () => {
  const { benchmarks, rows } = parseKradle(html);
  const board = (id: string) => rows.filter((r) => r.benchmarkId === id);

  it("reads the overall board with each model's cost per run and effort, and keeps the human out of the rows", () => {
    const main = board(KRADLE_ID);
    expect(main).toHaveLength(34);
    expect(main[0]).toMatchObject({ modelLabel: "GPT-6.3 Astra", value: 80.63, effort: "medium" });
    expect(main[0].costUsd).toBeCloseTo(1.404, 3);
    expect(main.find((r) => r.modelLabel === "Claude Opus 5.5")?.effort).toBeUndefined();
    expect(main.find((r) => r.modelLabel === "Gemma 4 31B")?.effort).toBe("none");
    expect(main.some((r) => /sethbling/i.test(r.modelLabel))).toBe(false);
    expect(benchmarks[0]).toMatchObject({
      id: KRADLE_ID,
      unit: "score",
      defaultWeight: 0,
      notice: "SethBling, a skilled human player, scores 77.21 here.",
    });
  });

  it("offers the five categories as views, named as the site names them", () => {
    expect(benchmarks.slice(1).map((b) => [b.id, b.variantLabel, b.variantOf])).toEqual(
      ["collaboration", "economy", "conflict", "logic", "creativity"].map((s) => [
        `${KRADLE_ID}-${s}`,
        s[0].toUpperCase() + s.slice(1),
        KRADLE_ID,
      ]),
    );
    // The page's "strategy" key is its Economy page, "survival" its Conflict page.
    expect(board(`${KRADLE_ID}-economy`).find((r) => r.modelLabel === "GPT-6.2 Astra")?.value).toBe(90);
    expect(board(`${KRADLE_ID}-conflict`).find((r) => r.modelLabel === "GPT-6.2 Astra")?.value).toBe(63.33);
    expect(board(`${KRADLE_ID}-economy`).every((r) => r.costUsd === undefined)).toBe(true);
  });

  it("fails on a category it has not named", () => {
    expect(() => parseKradle(html.replaceAll('\\"logic\\":{', '\\"stealth\\":{'))).toThrow(/new category "stealth"/);
  });

  it("resolves every model, with Step 5 as the release the page's own model id names", () => {
    const unmatched = board(KRADLE_ID)
      .filter((r) => !normalizeLabel(r.modelLabel, r.effort).ok)
      .map((r) => r.modelLabel);
    expect(unmatched).toEqual([]);
    expect(html).toContain('\\"modelId\\":\\"stepfun/step-5\\"');
    expect(normalizeLabel("Step 5", "medium")).toMatchObject({ modelId: "step-5", effort: "medium" });
  });

  it("has a catalog entry for each board", () => {
    for (const b of benchmarks) expect(catalogEntry(b)?.d, b.id).toBeTruthy();
  });

  it("gives a view its parent board's size and facts", () => {
    const view = { id: `${KRADLE_ID}-logic`, variantOf: KRADLE_ID };
    expect(sizeOf(view)).toBeDefined();
    expect([sizeOf(view), factsOf(view)]).toEqual([sizeOf({ id: KRADLE_ID }), factsOf({ id: KRADLE_ID })]);
  });
});
