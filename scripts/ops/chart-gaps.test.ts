import { beforeAll, describe, expect, it } from "vitest";
import { loadSnapshot } from "../../src/data/load";
import { latestAAIndex } from "../../src/data/aa-index";
import type { Snapshot } from "../../src/data/types";
import { computeIndex, DATA_PAGE_VIEW } from "../../src/engine";
import { addBenchmarks } from "../../src/lib/ask-commands";
import { leaders, leadersLeftOut, withLeaders } from "../../src/lib/leaders";
import { aaIndexMix } from "../../src/onboarding/defaults";
import { chartGaps } from "./chart-gaps";

// A finished day, not `latest`: the scrape job runs the same check on every snapshot it publishes.
let day: Snapshot, index: string;
beforeAll(async () => {
  day = (await loadSnapshot("2026-12-23"))!;
  index = latestAAIndex(day)!.id;
});
const without = (drop: (o: Snapshot["observations"][number]) => boolean): Snapshot => ({
  ...day,
  observations: day.observations.filter((o) => !drop(o)),
});
const effortsOf = (r: ReturnType<typeof computeIndex>, model: string) =>
  r.ranked
    .filter((x) => x.model.id === model)
    .map((x) => x.variant.effort)
    .sort();

describe("what a visitor would find missing", () => {
  it("is nothing on a good day: every model and effort Artificial Analysis scored is ranked and priced", () => {
    expect(chartGaps(day, day)).toEqual([]);
    const r = computeIndex(day, { ...aaIndexMix(day), variants: "all", costBasis: "api" }, DATA_PAGE_VIEW);
    for (const id of ["claude-opus-5.6", "claude-sonnet-5.6"]) {
      expect(effortsOf(r, id), id).toEqual(["high", "low", "max", "medium", "xhigh"]);
      expect(
        r.ranked.filter((x) => x.model.id === id).every((x) => x.costUsd! > 0),
        id,
      ).toBe(true);
    }
  });
  it("names an effort that went missing since the last snapshot", () => {
    const lost = without((o) => o.benchmarkId === index && o.variantId.startsWith("claude-sonnet-5.6@low"));
    expect(chartGaps(lost, day).join()).toMatch(/gone now: claude-sonnet-5\.6@low$/);
  });
  it("names leaders a new version of the index dropped, and an index that is not there at all", () => {
    const next = `${index}.9`,
      moved: Snapshot = {
        ...day,
        benchmarks: [...day.benchmarks, { ...latestAAIndex(day)!, id: next, name: "Next" }],
        observations: [
          ...day.observations,
          ...day.observations
            .filter((o) => o.benchmarkId === index && !o.variantId.startsWith("claude-opus-5.6"))
            .map((o) => ({ ...o, benchmarkId: next })),
        ],
      };
    expect(chartGaps(moved, day).join()).toMatch(/not on Next: claude-opus-5\.6/);
    expect(
      chartGaps({ ...day, benchmarks: day.benchmarks.filter((b) => !b.id.startsWith("aa-intelligence-index")) }),
    ).toHaveLength(1);
  });
});

describe("a ranking by many benchmarks", () => {
  const page = () => ({ snapshot: day, pool: [], autoHidden: [] });
  it("keeps today's leading models when every Artificial Analysis benchmark is picked", () => {
    const all = day.benchmarks
        .filter((b) => b.id.startsWith("aa-") && !b.proxy && b.category !== "speed" && b.category !== "cost")
        .map((b) => b.id),
      mix = addBenchmarks(all, true)(page())(aaIndexMix(day));
    const r = computeIndex(day, { ...mix, variants: "all" }, DATA_PAGE_VIEW),
      there = new Set(r.ranked.map((x) => x.model.id));
    for (const id of leaders(day)) expect(there.has(id), id).toBe(true);
    expect(effortsOf(r, "claude-sonnet-5.6")).toHaveLength(5);
    // The older models' easy benchmarks do not put them on top.
    expect(leaders(day).slice(0, 4)).toContain(r.ranked[0].model.id);
    // At the usual strictness they are gone, and the page says which.
    const plain = { ...mix, strictness: 50, estimateMissing: false },
      before = computeIndex(day, { ...plain, variants: "all" }, DATA_PAGE_VIEW),
      left = leadersLeftOut(day, before).map((m) => m.id);
    expect(left).toEqual(expect.arrayContaining(["claude-opus-5.6", "claude-sonnet-5.6"]));
    expect(leadersLeftOut(day, before, new Set(left))).toEqual([]);
    expect(
      leadersLeftOut(day, computeIndex(day, { ...withLeaders(day, plain, before), variants: "all" }, DATA_PAGE_VIEW)),
    ).toEqual([]);
  });
  it("leaves a mix that has them as it is", () => {
    const mix = aaIndexMix(day);
    expect(withLeaders(day, mix)).toBe(mix);
    expect(addBenchmarks([index], true)(page())(mix)).toMatchObject({
      strictness: mix.strictness,
      estimateMissing: false,
    });
  });
});
