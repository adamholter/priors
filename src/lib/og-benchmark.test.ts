import { describe, expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { benchmarkStanding, renderBenchmarkCard, renderBenchmarkChart } from "./og-benchmark";
import { encodeIndex } from "./url";
import { benchmarkIndex, benchmarkSnapshot } from "./benchmark-page";
import { FINISHED_DAY } from "@/data/finished-day";

describe("benchmark share card", async () => {
  const snap = (await loadSnapshot(FINISHED_DAY))!;

  it("renders a PNG card with and without a cost chart, and nothing for an unknown id", async () => {
    for (const id of ["frontiercode-1.1-main", "arena-text"]) {
      const png = await renderBenchmarkCard(snap, id);
      expect(png?.subarray(1, 4).toString()).toBe("PNG");
    }
    expect(await renderBenchmarkCard(snap, "nope")).toBeNull();
  });

  it("uses the benchmark's own published results only", () => {
    const s = benchmarkStanding(snap, "deepswe-1.1")!;
    expect(s.ranked.every((r) => r.values.every((v) => !v.estimated))).toBe(true);
  });

  it("draws the chart a copied link names, in its settings and scheme, instead of the general card", async () => {
    const id = "frontiercode-1.1-main",
      i = encodeIndex({ ...benchmarkIndex(benchmarkSnapshot(snap, id), id), costBasis: "api" });
    const general = (await renderBenchmarkCard(snap, id))!;
    const [rankings, dark] = await Promise.all(
      ["rankings", "cost"].map((c) => renderBenchmarkChart(snap, id, new URLSearchParams({ c, i, scheme: "dark" }))),
    );
    for (const png of [rankings, dark]) {
      expect(png?.subarray(1, 4).toString()).toBe("PNG");
      expect(png!.equals(general)).toBe(false);
    }
    // Light and dark differ: the card is drawn in the scheme it was copied in.
    const light = await renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i, scheme: "light" }));
    expect(light!.equals(dark!)).toBe(false);
    const custom = await renderBenchmarkChart(
      snap,
      id,
      new URLSearchParams({ c: "cost", i, scheme: "light", fx: "score / value" }),
    );
    expect(custom?.equals(light!)).toBe(false);
    expect(await renderBenchmarkChart(snap, "nope", new URLSearchParams({ c: "cost" }))).toBeNull();
  });
});
