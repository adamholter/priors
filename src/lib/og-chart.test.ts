import { describe, expect, it } from "vitest";
import type { Lab, Snapshot } from "../data/types";
import type { IndexConfig, RankedVariant } from "../engine";
import { LIGHT_PALETTE } from "../components/chart/theme";
import { MIN_MODELS } from "./chart-focus";
import { cardPreset, renderChartPng, renderFramedPng, renderSplitPng, scatterSpec } from "./og-chart";

const labs: Lab[] = [
  { id: "anthropic", name: "Anthropic", color: "#C76B55" },
  { id: "openai", name: "OpenAI", color: "#547B65" },
];

function ranked(
  modelId: string,
  name: string,
  labId: string,
  effort: string,
  score: number,
  costUsd: number,
): RankedVariant {
  return {
    model: { id: modelId, name, labId },
    variant: { id: `${modelId}@${effort}`, effort },
    score,
    costUsd,
  } as unknown as RankedVariant;
}

const points = [
  ranked("alpha", "Alpha", "anthropic", "high", 91, 0.12),
  ranked("alpha", "Alpha", "anthropic", "low", 86, 0.08),
  ranked("beta", "Beta", "openai", "high", 83, 0.16),
  ranked("beta", "Beta", "openai", "low", 78, 0.1),
];

const index = (highlight: string[]): IndexConfig => ({
  id: "test",
  name: "Test",
  weights: {},
  required: [],
  cutoff: 5,
  estimateMissing: true,
  variants: "all",
  paretoVariants: "all",
  highlight,
});

describe("share-card chart highlights", () => {
  it("plots linked formulas with their scale and omits rows missing an input", () => {
    const s = { date: "2026-12-26", benchmarks: [], observations: [], variants: [] } as unknown as Snapshot;
    const rows = [...points, { ...ranked("gamma", "Gamma", "openai", "low", 99, 1), costUsd: undefined }];
    const card = (formula: string) =>
      scatterSpec(s, rows, index([]), "cost", "all", "log", undefined, undefined, true, [], {
        formula,
        formulaBetter: "lower",
      })!;
    const spec = card("value - score");
    expect(spec.pts.map((p) => p.x)).toEqual(points.map((r) => r.costUsd! - r.score));
    expect(spec.chart).toMatchObject({ better: "lower", scale: "linear", xName: "value - score" });
    expect(spec.title).toContain("value - score");
    expect(card("score / cost").pts.map((p) => p.x)).toEqual(points.map((r) => r.score / r.costUsd!));
    expect(card("unknown").pts.map((p) => p.x)).toEqual(points.map((r) => r.costUsd));
    expect(card("score / 0").pts).toEqual([]);
  });

  it("uses the default chart models for scatter previews independently of metric bars", () => {
    const next = Array.from({ length: MIN_MODELS - 4 }, (_, i) => `next-${i}@high`);
    const candidates = [
      ranked("best", "Best", "anthropic", "high", 100, 0.12),
      ranked("best", "Best", "anthropic", "low", 90, 0.08),
      ranked("second", "Second", "openai", "high", 95, 0.14),
      ranked("third", "Third", "openai", "high", 90, 0.16),
      ranked("frontier", "Frontier", "anthropic", "high", 80, 0.02),
      ...Array.from({ length: MIN_MODELS - 4 }, (_, i) =>
        ranked(`next-${i}`, `Next ${i}`, "openai", "high", 70 - i, 0.3),
      ),
      ranked("hidden", "Hidden", "openai", "high", 60, 0.3),
    ];
    const spec = scatterSpec({} as Snapshot, candidates, index([]), "cost", "all")!;
    expect(spec.pts.map((p) => p.r.variant.id)).toEqual([
      "best@high",
      "best@low",
      "second@high",
      "third@high",
      "frontier@high",
      ...next,
    ]);
    const all = scatterSpec(
      {} as Snapshot,
      candidates,
      index([]),
      "cost",
      "all",
      undefined,
      undefined,
      undefined,
      true,
    )!;
    expect(all.pts).toHaveLength(6 + next.length);
    const curated = scatterSpec({} as Snapshot, candidates, { ...index([]), excludeModels: [] }, "cost")!;
    expect(curated.pts).toEqual(all.pts);
    expect(spec.barPts?.map((p) => p.r.variant.id)).toEqual([
      "best@high",
      "best@low",
      "second@high",
      "third@high",
      "frontier@high",
    ]);
  });

  it("renders dense charts without passing clipped labels to the PNG renderer", async () => {
    const dense = Array.from({ length: 80 }, (_, i) =>
      ranked(`model-${i}`, `Model ${i}`, "anthropic", "high", 80, 0.1),
    );
    const spec = scatterSpec({} as Snapshot, dense, index([]), "cost", "all", undefined, undefined, undefined, true)!;
    expect(spec.pts).toHaveLength(80);
    const image = await renderChartPng(spec, labs, LIGHT_PALETTE);
    expect(image?.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  });
  it("draws a metric's bars in its own unit, without the scatter's log label", async () => {
    const spec = scatterSpec({} as Snapshot, points, index([]), "cost", "all")!;
    const bars = (xName: string, xLabel: string) =>
      renderChartPng(
        { ...spec, chart: { ...spec.chart, xName, xLabel, formatX: (x) => `${x}k`, formatValue: undefined } },
        labs,
        LIGHT_PALETTE,
        "bars",
      );
    expect(Buffer.compare((await bars("Output tokens (log)", ""))!, (await bars("Output tokens", "tok"))!)).toBe(0);
  });
  it("places the title and plot of a lab-split preview where the editor put them", async () => {
    const spec = scatterSpec({} as Snapshot, points, index([]), "cost", "all")!,
      frame = { w: 600, h: 700, heading: "Score vs\ncost per task" };
    const image = await renderSplitPng(spec, labs, LIGHT_PALETTE, { ...frame, place: { ts: 44, py: 74, ph: -74 } });
    expect(Buffer.compare(image, await renderSplitPng(spec, labs, LIGHT_PALETTE, frame))).not.toBe(0);
  });
  it("draws a starred model's guides and a moved name's lead line in one preview", async () => {
    const spec = scatterSpec({} as Snapshot, points, index(["beta@low"]), "cost", "all")!,
      frame = { w: 600, h: 400 };
    const image = await renderFramedPng(spec, labs, LIGHT_PALETTE, {
      ...frame,
      view: { names: { "beta@low": { dx: 60, dy: 60 } } },
    });
    expect(image && Buffer.compare(image, (await renderFramedPng(spec, labs, LIGHT_PALETTE, frame))!)).not.toBe(0);
  });
  it("filters saved removals before selecting and rendering preview marks", async () => {
    const spec = scatterSpec({} as Snapshot, points, index(["beta@low"]), "cost", "all", "linear", {
      models: ["alpha"],
      efforts: ["beta@high"],
    });
    expect(spec?.pts.map((p) => p.r.variant.id)).toEqual(["beta@low"]);
    for (const kind of ["scatter", "bars"] as const) {
      const image = await renderChartPng(spec!, labs, LIGHT_PALETTE, kind);
      expect(image?.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      const empty = scatterSpec({} as Snapshot, points, index([]), "cost", "all", undefined, {
        models: ["alpha", "beta"],
        efforts: [],
      });
      expect(empty?.pts).toEqual([]);
      const emptyImage = await renderChartPng(empty!, labs, LIGHT_PALETTE, kind);
      expect(emptyImage?.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(emptyImage && image && Buffer.compare(emptyImage, image)).not.toBe(0);
    }
  });
  it("uses the linked scale in cost previews without changing points or highlights", () => {
    const spec = scatterSpec({} as Snapshot, points, index(["beta@low"]), "cost", "all", "linear");
    expect(spec?.chart.scale).toBe("linear");
    expect(spec?.chart.xName).not.toContain("log");
    expect(spec?.highlight).toEqual(["beta@low"]);
    expect(spec?.pts.map((p) => p.x)).toEqual(points.map((p) => p.costUsd));
    expect(scatterSpec({} as Snapshot, points, index([]), "cost", "all", "invalid")?.chart.scale).toBe("log");
  });
});

describe("link previews follow the page theme", () => {
  it("lets a requested scheme pick a paired theme's other version", () => {
    expect(cardPreset({ preset: "aa" }, "dark").id).toBe("aa-dark");
    expect(cardPreset({ preset: "slop" }, "light").id).toBe("slop-light");
    expect(cardPreset({ preset: "night" }, "light").id).toBe("bone");
    expect(cardPreset({ preset: "bone" }, "dark").id).toBe("night");
    expect(cardPreset({ preset: "graphite" }, "light").id).toBe("graphite");
  });
});

describe("share-card chart follows the page's reasoning efforts", () => {
  const withEfforts = (efforts?: string[]): IndexConfig => ({ ...index([]), efforts });
  const ids = (efforts?: string[]) =>
    scatterSpec({} as Snapshot, points, withEfforts(efforts), "cost")!
      .pts.map((p) => p.r.variant.id)
      .sort();
  it("filters out none before selecting the frontier and lab leaders", () => {
    const withNone = [...points, ranked("alpha", "Alpha", "anthropic", "none", 60, 0.01)];
    const spec = scatterSpec({} as Snapshot, withNone, withEfforts(), "cost")!;
    expect(spec.pts.map((p) => p.r.variant.id)).not.toContain("alpha@none");
    expect(spec.pts.map((p) => p.r.variant.id)).toEqual(["alpha@high", "alpha@low", "beta@high", "beta@low"]);
    const all = scatterSpec(
      {} as Snapshot,
      withNone,
      withEfforts(),
      "cost",
      "all",
      undefined,
      undefined,
      undefined,
      true,
    )!;
    expect(all.pts.map((p) => p.r.variant.id)).toEqual(points.map((p) => p.variant.id));
  });
  it("draws exactly the chosen efforts", () => {
    expect(ids(["low"])).toEqual(["alpha@low", "beta@low"]);
    expect(ids(["high"])).toEqual(["alpha@high", "beta@high"]);
    expect(ids([])).toEqual([]);
  });
});
