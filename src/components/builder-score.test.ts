import { expect, it } from "vitest";
import type { IndexConfig } from "@/engine";
import { builderInputs } from "./builder-score";

it("keeps scoring inputs stable only across display edits", () => {
  const inputs = builderInputs();
  const base: IndexConfig = { id: "a", name: "A", weights: { a: 1 }, required: [], cutoff: 5, estimateMissing: true, variants: "all" };
  const display: IndexConfig = { ...base, taskColumns: true, rankingVariants: "all", rankingEfforts: ["high"], paretoVariants: "best", speedTiers: ["fast"] };
  const first = inputs(display);
  expect(first).toEqual(base);
  expect(inputs(base)).toBe(first);
  for (const edit of [{ efforts: ["high"] }, { highlight: ["m"] }, { weights: {} }, { excludeModels: [] }]) {
    const before = inputs(base), changed = inputs({ ...base, ...edit });
    expect(changed).not.toBe(before);
    expect(inputs(base)).not.toBe(changed);
  }
});
