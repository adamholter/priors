import { expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import type { IndexConfig } from "@/engine";
import { knownLeaders, leadersKey, scoreLeaders } from "./mix-leaders";

const base: IndexConfig = {
  id: "a",
  name: "A",
  weights: { a: 1 },
  required: [],
  cutoff: 5,
  estimateMissing: true,
  variants: "all",
};

it("keys a mix's leaders on every setting but its id and name", () => {
  const key = leadersKey(base);
  expect(leadersKey({ ...base, id: "b", name: "Renamed" })).toBe(key);
  // Plan and reset choices reach the key through the config, and a field nobody has listed yet counts too.
  for (const edit of [
    { weights: { a: 2 } },
    { rankingEfforts: ["high"] },
    { subscriptionPlans: { openai: "Pro" } },
    { planResets: true },
    { excludeModels: ["m"] },
    { aFieldAddedLater: 1 },
  ])
    expect(leadersKey({ ...base, ...edit } as IndexConfig)).not.toBe(key);
});

it("keeps leaders per snapshot, and never drops one of the mixes being compared", () => {
  // Mixes with nothing weighted: no scoring, only the keeping.
  const snapshot = {} as Snapshot,
    refreshed = {} as Snapshot,
    mixes = Array.from({ length: 150 }, (_, i): IndexConfig => ({ ...base, weights: {}, strictness: i }));
  const known = (list: IndexConfig[], s = snapshot) => list.filter((m) => knownLeaders(s, leadersKey(m))).length;
  for (const m of mixes) scoreLeaders(snapshot, m, mixes.length);
  expect(known(mixes)).toBe(150);
  expect(known(mixes, refreshed)).toBe(0);
  for (const m of mixes) scoreLeaders(refreshed, m);
  expect(known(mixes, refreshed)).toBe(100);
});
