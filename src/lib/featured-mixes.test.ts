import { describe, expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { featuredMixes } from "./featured-mixes";
import { FINISHED_DAY } from "@/data/finished-day";

describe("featured mixes on today's data", async () => {
  const snapshot = (await loadSnapshot(FINISHED_DAY))!, mixes = featuredMixes(snapshot);
  it("offers every hand-built mix, each on benchmarks the snapshot has", () => {
    expect(mixes.map((m) => m.id)).toEqual(["featured-intelligence-index", "featured-coding", "featured-knowledge-work", "featured-science-reasoning"]);
    const have = new Set(snapshot.benchmarks.map((b) => b.id));
    for (const m of mixes) expect(Object.keys(m.weights).filter((id) => !have.has(id))).toEqual([]);
  });
});
