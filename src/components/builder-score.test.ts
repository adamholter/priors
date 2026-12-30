import { expect, it } from "vitest";
import type { IndexConfig } from "@/engine";
import { builderInputs, defaultScoreCache, mergeEdit } from "./builder-score";

it("keeps scoring inputs stable only across display edits", () => {
  const inputs = builderInputs();
  const base: IndexConfig = {
    id: "a",
    name: "A",
    weights: { a: 1 },
    required: [],
    cutoff: 5,
    estimateMissing: true,
    variants: "all",
  };
  const display: IndexConfig = {
    ...base,
    taskColumns: true,
    rankingVariants: "all",
    rankingEfforts: ["high"],
    paretoVariants: "best",
    speedTiers: ["fast"],
  };
  const first = inputs(display);
  expect(first).toEqual(base);
  expect(inputs(base)).toBe(first);
  for (const edit of [{ efforts: ["high"] }, { highlight: ["m"] }, { weights: {} }, { excludeModels: [] }]) {
    const before = inputs(base),
      changed = inputs({ ...base, ...edit });
    expect(changed).not.toBe(before);
    expect(inputs(base)).not.toBe(changed);
  }
});

it("reuses the default ranking only for the same snapshot and bypasses edits", () => {
  const score = defaultScoreCache((snapshot: object, config) => ({ snapshot, config }));
  const base: IndexConfig = {
    id: "a",
    name: "A",
    weights: { a: 1 },
    required: [],
    cutoff: 5,
    estimateMissing: true,
    variants: "all",
  };
  const snapshot = {},
    first = score(snapshot, base, true);
  expect(score(snapshot, { ...base }, true)).toBe(first);
  expect(score(snapshot, { ...base, planResets: true }, false)).not.toBe(first);
  expect(score({}, base, true)).not.toBe(first);
  expect(score(snapshot, base, true)).toBe(first);
});

it("composes edits made from one render, including removals and separate sliders", () => {
  const shown: IndexConfig = {
    id: "a",
    name: "A",
    weights: { a: 1, b: 2 },
    required: [],
    cutoff: 5,
    estimateMissing: true,
    variants: "all",
    taskColumns: true,
  };
  const first = { ...shown, rankingEfforts: ["low"], weights: { ...shown.weights, a: 4 } };
  const second = { ...shown, releasedAfter: "", weights: { ...shown.weights, b: 8 } };
  delete second.taskColumns;
  const both = mergeEdit(shown, first, second);
  expect(both).toEqual({ ...second, rankingEfforts: ["low"], weights: { a: 4, b: 8 } });
  expect(
    mergeEdit(shown, both, { ...shown, releasedAfter: "2026-01-01", rankingEfforts: undefined }).releasedAfter,
  ).toBe("2026-01-01");
  expect(mergeEdit(shown, first, { ...shown, weights: {} }).weights).toEqual({});
  expect(shown.weights).toEqual({ a: 1, b: 2 });
});
