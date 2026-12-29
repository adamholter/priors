import { expect, it } from "vitest";
import type { IndexConfig } from "@/engine";
import { builderInputs, defaultScoreCache } from "./builder-score";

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
