import { expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import { mergeImports } from "./import-merge";

const benchmark = { id: "puzzles", name: "Puzzles", description: "Puzzle ratings", url: "https://example.org", category: "games", unit: "elo", higherIsBetter: true } as const;
const snapshot: Snapshot = {
  version: 1, date: "", generatedAt: "", labs: [], sources: [], models: [], benchmarks: [], observations: [], series: [],
  variants: ["gemini-4", "gemini-4-neon", "gemini-4-carbon"].flatMap((modelId) =>
    (["high", "xhigh", "max"] as const).map((effort) => ({ id: modelId + "@" + effort, modelId, effort }))),
};
const row = (modelLabel: string, value: number) => ({ modelLabel, value, sourceUrl: benchmark.url });

it("uses native Gemini levels for imports and respects explicit levels and opt-outs", () => {
  const rows = [row("Gemini 4 Neon", 1522), row("Gemini 4 Argon", 1255), row("Gemini 4 Neon (max)", 1), { ...row("Gemini 4 Carbon", 2), effortUnstated: true }];
  expect(mergeImports(snapshot, [{ benchmark, rows }]).snapshot.observations.map(o => o.variantId))
    .toEqual(["gemini-4-neon@xhigh", "gemini-4@high", "gemini-4-neon@max", "gemini-4-carbon@default"]);
});

it("keeps both Argon puzzle measurements regardless of row order", () => {
  const pair = [row("gemini-4-argon", 1843), row("gemini-4-argon-high", 2150)];
  for (const variants of [snapshot.variants, [{ modelId: "gemini-4", effort: "low" as const, id: "gemini-4@low" }]]) {
    for (const rows of [pair, [...pair].reverse()]) {
      const obs = mergeImports({ ...snapshot, variants }, [{ benchmark, rows }]).snapshot.observations;
      expect(Object.fromEntries(obs.map(o => [o.variantId, o.value]))).toEqual({ "gemini-4@default": 1843, "gemini-4@high": 2150 });
    }
  }
});
