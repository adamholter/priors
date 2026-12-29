import { expect, it } from "vitest";
import type { Snapshot } from "../../src/data/types";
import type { LibraryFit, MixLibrary } from "../../src/onboarding/library";
import { fitInParallel, localWorkers } from "./library-fits";

const lineup = ["a", "b", "c"],
  models = [...lineup, "d"];
const benchmarks = ["deepswe-1.1", "simplebench"].map((id) => ({
  id,
  name: id,
  category: "coding" as const,
  sourceId: "fixture",
  url: "",
  description: "",
  unit: "percent" as const,
  higherIsBetter: true,
}));
const snapshot: Snapshot = {
  version: 1,
  date: "2026-12-24",
  generatedAt: "",
  labs: [{ id: "fixture", name: "Fixture", color: "#000" }],
  models: models.map((id) => ({ id, name: id, labId: "fixture", kind: "llm", reasoning: false, aliases: [] })),
  variants: models.map((id) => ({ id: `${id}@default`, modelId: id, effort: "default" })),
  benchmarks,
  observations: benchmarks.flatMap((b) =>
    models.map((id, i) => ({
      benchmarkId: b.id,
      variantId: `${id}@default`,
      value: 90 - i * 10,
      observedAt: "",
      sourceUrl: "",
    })),
  ),
  series: [],
  sources: [],
};
const library: MixLibrary = {
  date: snapshot.date,
  settingsKey: "",
  columns: {},
  mixes: { capabilities: [], knowledge: [], "problem-solving": [], general: [] },
};

it("keeps a stored fit that still holds without starting a worker", async () => {
  const stored: LibraryFit = {
    lineup,
    focus: "general",
    weights: { simplebench: 100 },
    settings: { strictness: 50, estimateMissing: true, effortMatching: "calibrated" },
    exact: true,
    fitScore: 100,
    fingerprint: "yesterday",
  };
  const out = await fitInParallel(
    snapshot,
    { library, quality: {}, known: [stored], fingerprint: "today" },
    [{ lineup, focus: "general", budget: 45_000 }],
    () => {},
  );
  expect(out.byWorker).toEqual({ recheck: 1 });
  expect(out.fits[0]).toMatchObject({ lineup, exact: true, fingerprint: "today" });
});

it("starts fewer workers when memory is short, and always one", () => {
  expect([20e9, 2.8e9, 1e9].map((free) => localWorkers(free))).toEqual([4, 3, 1]);
});
