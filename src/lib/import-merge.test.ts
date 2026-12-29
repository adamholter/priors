import { expect, it } from "vitest";
import type { Snapshot } from "@/data/types";
import { mergeImports } from "./import-merge";

const bench = (id: string, name = id) => ({
  id,
  name,
  url: "https://example.com",
  description: "A made-up benchmark.",
  unit: "percent" as const,
  higherIsBetter: true,
  category: "coding" as const,
});
const row = (modelLabel: string, value: number, effort?: string) => ({
  modelLabel,
  value,
  effort,
  sourceUrl: "https://example.com",
});

it("replaces scraped and earlier benchmarks with the last import of an id, and files unlabelled rows under the highest effort seen so far", () => {
  const base = {
    date: "2026-12-24",
    benchmarks: [bench("x"), bench("y")],
    observations: [
      { benchmarkId: "x", variantId: "old@high", value: 1 },
      { benchmarkId: "y", variantId: "old@high", value: 2 },
    ],
    variants: [],
    models: [],
  } as unknown as Snapshot;
  const copy = structuredClone(base);
  const { snapshot: s, unknown } = mergeImports(base, [
    { benchmark: bench("x", "first"), rows: [row("GPT-99", 10), row("GPT-99", 11, "max"), row("???", 12)] },
    { benchmark: bench("z"), rows: [row("GPT-99", 20, "low"), row("GPT-99", 21)] },
    { benchmark: bench("x", "second"), rows: [row("GPT-99", 30, "low")] },
  ]);
  expect(s.benchmarks.map((b) => b.name)).toEqual(["y", "z", "second"]);
  expect(s.observations.map((o) => [o.benchmarkId, o.variantId, o.value])).toEqual([
    ["y", "old@high", 2],
    ["z", "gpt-99@low", 20],
    ["z", "gpt-99@max", 21],
    ["x", "gpt-99@low", 30],
  ]);
  // The replaced import's rows still name efforts.
  expect(s.variants.map((v) => v.id)).toEqual(["gpt-99@default", "gpt-99@max", "gpt-99@low"]);
  expect(s.models.map((m) => m.id)).toEqual(["gpt-99"]);
  expect(unknown).toEqual(["???"]);
  expect(base).toEqual(copy);
});

const benchmark = {
  id: "puzzles",
  name: "Puzzles",
  description: "Puzzle ratings",
  url: "https://example.org",
  category: "games",
  unit: "elo",
  higherIsBetter: true,
} as const;
const snapshot: Snapshot = {
  version: 1,
  date: "",
  generatedAt: "",
  labs: [],
  sources: [],
  models: [],
  benchmarks: [],
  observations: [],
  series: [],
  variants: ["gemini-4", "gemini-4-neon", "gemini-4-carbon"].flatMap((modelId) =>
    (["high", "xhigh", "max"] as const).map((effort) => ({ id: modelId + "@" + effort, modelId, effort })),
  ),
};
const puzzleRow = (modelLabel: string, value: number) => ({ modelLabel, value, sourceUrl: benchmark.url });

it("uses native Gemini levels for imports and respects explicit levels and opt-outs", () => {
  const rows = [
    puzzleRow("Gemini 4 Neon", 1522),
    puzzleRow("Gemini 4 Argon", 1255),
    puzzleRow("Gemini 4 Neon (max)", 1),
    { ...puzzleRow("Gemini 4 Carbon", 2), effortUnstated: true },
  ];
  expect(mergeImports(snapshot, [{ benchmark, rows }]).snapshot.observations.map((o) => o.variantId)).toEqual([
    "gemini-4-neon@xhigh",
    "gemini-4@high",
    "gemini-4-neon@max",
    "gemini-4-carbon@default",
  ]);
});

it("keeps both Argon puzzle measurements regardless of row order", () => {
  const pair = [puzzleRow("gemini-4-argon", 1843), puzzleRow("gemini-4-argon-high", 2150)];
  for (const variants of [snapshot.variants, [{ modelId: "gemini-4", effort: "low" as const, id: "gemini-4@low" }]]) {
    for (const rows of [pair, [...pair].reverse()]) {
      const obs = mergeImports({ ...snapshot, variants }, [{ benchmark, rows }]).snapshot.observations;
      expect(Object.fromEntries(obs.map((o) => [o.variantId, o.value]))).toEqual({
        "gemini-4@default": 1843,
        "gemini-4@high": 2150,
      });
    }
  }
});
