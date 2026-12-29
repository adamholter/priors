import { describe, expect, it } from "vitest";
import type { ScatterPoint } from "./scatter-option";
import { barsOption, defaultBarModels, filterBarModels, barLabelFit, selectBars } from "./bars-option";
import { LIGHT_PALETTE } from "./theme";

const point = (model: string, effort: string, score: number, metric: number): ScatterPoint => ({
  x: metric,
  r: {
    model: { id: model, name: model },
    variant: { id: `${model}@${effort}`, effort },
    score,
    rank: 100 - score,
  } as ScatterPoint["r"],
});

describe("default vertical metric visibility", () => {
  it("adds Pareto models and the index top three distinct models", () => {
    const points = [
      point("top-1", "default", 100, 10),
      point("top-2", "default", 95, 20),
      point("top-3", "default", 90, 30),
      point("frontier", "low", 80, 1),
      point("frontier", "high", 70, 40),
      point("hidden", "default", 60, 50),
    ];
    const visible = defaultBarModels(
      points,
      "lower",
      points.map((p) => p.r),
    );
    expect([...visible].sort()).toEqual(["frontier", "top-1", "top-2", "top-3"]);
    expect(
      filterBarModels(points, visible)
        .filter((p) => p.r.model.id === "frontier")
        .map((p) => p.r.variant.id),
    ).toEqual(["frontier@low", "frontier@high"]);
  });
});

describe("selectBars highlights", () => {
  const points = [
    point("top", "default", 98, 10),
    point("next", "default", 90, 20),
    point("pinned", "low", 50, 30),
    point("pinned", "high", 70, 40),
  ];

  it("keeps every effort of a highlighted model inside the model cap", () => {
    const selected = selectBars(points, "higher", 2, ["pinned"]);
    expect(selected.map((p) => p.r.variant.id)).toEqual(["top@default", "pinned@low", "pinned@high"]);
  });

  it("keeps exact effort highlights even when selections exceed the cap", () => {
    const selected = selectBars(points, "lower", 1, ["pinned@low", "next"]);
    expect(selected.map((p) => p.r.variant.id)).toEqual(["next@default", "pinned@low", "pinned@high"]);
  });
});

it("sorts model groups by each group's maximum metric and efforts ascending inside each group", () => {
  const points = [
    point("zeta", "low", 70, 10),
    point("alpha", "high", 80, 8),
    point("beta", "default", 90, 5),
    point("alpha", "low", 60, 3),
  ];
  expect(selectBars(points, "higher", 10).map((p) => p.r.variant.id)).toEqual([
    "beta@default",
    "alpha@low",
    "alpha@high",
    "zeta@low",
  ]);
});

describe("barLabelFit", () => {
  it("keeps values inside only when every one fits its bar, and turns them vertical past the slot", () => {
    expect(barLabelFit(["87s", "320s"], 10, 10, 1200, 28)).toBe("inside");
    expect(barLabelFit(["87.0s", "320s"], 10, 30, 1200, 28)).toBe("above");
    expect(barLabelFit(["87.0s"], 10, 60, 330, 28)).toBe("vertical");
  });
});

describe("zoomed value axis", () => {
  const yMin = (zoom: boolean, values: number[]) => {
    const bars = values.map((v, i) => point(`m${i}`, "default", 90 - i, v));
    const opt = barsOption({
      bars,
      labs: [],
      xName: "Uptime (%)",
      formatValue: (x) => `${x}%`,
      pal: LIGHT_PALETTE,
      narrow: false,
      zoomAxis: zoom,
    });
    return (opt.yAxis as { min?: number }).min;
  };
  it("starts near the data for measures that all sit near the top, such as uptime", () => {
    expect(yMin(true, [99.6, 99.9, 99.9])).toBe(99);
    expect(yMin(true, [99.9, 85])).toBe(55);
    expect(yMin(true, [99.9])).toBe(99);
  });
  it("leaves the axis alone by default", () => {
    expect(yMin(false, [99.6, 99.9])).toBeUndefined();
  });
});
