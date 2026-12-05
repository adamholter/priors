import { describe, expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { computeIndex } from "@/engine";
import { featuredMixes } from "./featured-mixes";
import { PICKER_PRESETS } from "./compare-ref";
import { choiceFromPreset } from "../components/compare/choice";

describe("featured mixes on today's data", async () => {
  const snapshot = (await loadSnapshot())!, mixes = featuredMixes(snapshot);
  it("offers every hand-built mix, each on benchmarks the snapshot has", () => {
    expect(mixes.map((m) => m.id)).toEqual(["featured-intelligence-index", "featured-coding", "featured-knowledge-work", "featured-science-reasoning"]);
    const have = new Set(snapshot.benchmarks.map((b) => b.id));
    for (const m of mixes) expect(Object.keys(m.weights).filter((id) => !have.has(id))).toEqual([]);
  });
  it("names every preset a picker offers, and no two of them rank the same top five", () => {
    const tops = PICKER_PRESETS.map((id) => {
      const choice = choiceFromPreset(snapshot, id);
      expect(choice, id).toBeDefined();
      const seen = new Set<string>();
      return computeIndex(snapshot, { ...choice!.config, variants: "all" }).ranked.filter((r) => !seen.has(r.model.id) && !!seen.add(r.model.id)).slice(0, 5).map((r) => r.model.id).join();
    });
    expect(new Set(tops).size).toBe(tops.length);
  });
});
