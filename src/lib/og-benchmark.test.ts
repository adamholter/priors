import { describe, expect, it } from "vitest";
import { loadSnapshot } from "@/data/load";
import { benchmarkDescription, benchmarkStanding, renderBenchmarkCard, renderBenchmarkChart } from "./og-benchmark";
import { encodeIndex } from "./url";
import { encodeEditor } from "./export-editor";
import { benchmarkIndex, benchmarkSnapshot } from "./benchmark-page";

describe("benchmark share card", async () => {
  const snap = (await loadSnapshot())!;

  it("previews the leaders with published values and the leader's plan cost against the API", () => {
    const s = benchmarkStanding(snap, "frontiercode-1.1-main")!;
    const text = benchmarkDescription(s);
    expect(text).toMatch(/^FrontierCode 1\.1 Main: .+ leads at \d+\.\d%/);
    expect(text).toMatch(/costs \$[\d.]+ per task, not \$[\d.]+ at API prices\./);
    expect(text).not.toMatch(/—/);
  });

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
    const id = "frontiercode-1.1-main", i = encodeIndex({ ...benchmarkIndex(benchmarkSnapshot(snap, id), id), costBasis: "api" });
    const general = (await renderBenchmarkCard(snap, id))!;
    for (const c of ["rankings", "cost"]) {
      const png = await renderBenchmarkChart(snap, id, new URLSearchParams({ c, i, scheme: "dark" }));
      expect(png?.subarray(1, 4).toString()).toBe("PNG");
      expect(png!.equals(general)).toBe(false);
    }
    // Light and dark differ: the card is drawn in the scheme it was copied in.
    const light = await renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i, scheme: "light" }));
    const dark = await renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i, scheme: "dark" }));
    expect(light!.equals(dark!)).toBe(false);
    expect(await renderBenchmarkChart(snap, "nope", new URLSearchParams({ c: "cost" }))).toBeNull();
  });

  it("draws a screenshot-editor link on the card-shaped canvas, so no platform crops it", async () => {
    const id = "frontiercode-1.1-main", i = encodeIndex(benchmarkIndex(benchmarkSnapshot(snap, id), id));
    const xe = encodeEditor({ w: 1036, h: 583, ratio: "16:9", theme: "slop", title: "Custom", heading: "Custom", view: { scale: "linear", frontier: false } });
    const png = (await renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i, xe })))!;
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
    expect(w / h).toBeCloseTo(1200 / 630, 2);
    const plain = (await renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i })))!;
    expect(plain.readUInt32BE(16) / plain.readUInt32BE(20)).toBeCloseTo(1200 / 630, 1);
    expect(png.equals(plain)).toBe(false);
  });

  it("previews a scaled picture from the desktop editor at its own size", async () => {
    const id = "frontiercode-1.1-main", i = encodeIndex(benchmarkIndex(benchmarkSnapshot(snap, id), id));
    const draw = (text?: number) => renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i, xe: encodeEditor({ w: 896, h: 452, ratio: "16:9", view: { text } }) }));
    const [plain, scaled, larger] = [await draw(), await draw(1), await draw(1.5)];
    expect(scaled!.equals(plain!)).toBe(false);
    expect(larger!.equals(scaled!)).toBe(false);
    expect([scaled!.readUInt32BE(16), scaled!.readUInt32BE(20)]).toEqual([plain!.readUInt32BE(16), plain!.readUInt32BE(20)]);
  });

  it("previews names where they were dragged in the screenshot editor", async () => {
    const id = "frontiercode-1.1-main", i = encodeIndex(benchmarkIndex(benchmarkSnapshot(snap, id), id)), top = benchmarkStanding(snap, id)!.ranked[0].variant.id;
    const draw = (names?: Record<string, { dx?: number; dy?: number; show?: boolean }>) => renderBenchmarkChart(snap, id, new URLSearchParams({ c: "cost", i, xe: encodeEditor({ w: 390, h: 480, view: { density: 1, names } }) }));
    const [as, moved] = [await draw(), await draw({ [top]: { dx: -70, dy: 90, show: true } })];
    expect(moved!.equals(as!)).toBe(false);
  });
});
