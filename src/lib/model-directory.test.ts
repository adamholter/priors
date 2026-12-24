import { describe, expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { modelDirectory } from "./model-directory";
import { sortModels } from "./model-list";
import { FINISHED_DAY } from "@/data/finished-day";

describe("model directory", () => {
  it("on a finished day's snapshot: ranked models in index order with no gaps, counts, cost per task and efforts for known models", async () => {
    const snapshot = (await loadSnapshot(FINISHED_DAY))!;
    const { items, indexName } = modelDirectory(snapshot);
    expect(indexName).toBeTruthy();
    expect(items.length).toBeGreaterThan(100);
    const ranked = sortModels(items, "rank", "asc").filter((x) => x.rank != null);
    expect(ranked.map((x) => x.rank)).toEqual(ranked.map((_, i) => i + 1));
    expect(ranked.slice(0, 20).every((x, i) => i === 0 || x.score! <= ranked[i - 1].score!)).toBe(true);
    // The best Opus of the day: a named one drops out of the ranking, and loses its efforts here, when the next is released.
    const opus = ranked.find((x) => x.id.startsWith("claude-opus-"))!;
    expect(opus).toMatchObject({ labName: "Anthropic" });
    expect(opus.benchmarks).toBeGreaterThan(20);
    expect(opus.costUsd).toBeGreaterThan(0);
    expect(opus.efforts!.length).toBeGreaterThan(1);
    expect(opus.efforts!.every((e, i) => i === 0 || e.score >= opus.efforts![i - 1].score)).toBe(true);
    expect(items.some((x) => "priceUsd" in x)).toBe(false);
    expect(items.some((x) => x.superseded)).toBe(true);
    expect(items.every((x) => snapshot.models.find((m) => m.id === x.id)?.kind === "llm")).toBe(true);
  });
  it("gives every unranked model that is not an older version a reason, and no ranked model one", async () => {
    const { items } = modelDirectory((await loadSnapshot(FINISHED_DAY))!);
    for (const x of items) {
      if (x.rank != null || x.superseded) expect(x.why, x.id).toBeUndefined();
      else expect(x.why, x.id).toBeDefined();
    }
  });
});
